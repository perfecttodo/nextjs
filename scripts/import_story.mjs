import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const prisma = new PrismaClient();

function makeHash(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function getNextStoryNumber(coverDir) {
  if (!fs.existsSync(coverDir)) return 1;
  const files = fs.readdirSync(coverDir);
  let max = 0;
  for (const f of files) {
    const m = f.match(/^story_(\d+)\.png$/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return max + 1;
}

function buildDefaultSvg({ bgTop = '#FFFBEB', bgBottom = '#D1FAE5', accent = '#EF4444', emoji = '📖' }) {
  return `<svg xmlns="http://w3.org" viewBox="0 0 800 600" width="800" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${bgTop}"/>
      <stop offset="100%" stop-color="${bgBottom}"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bg)"/>
  <circle cx="400" cy="285" r="150" fill="#FFFFFF" opacity="0.75"/>
  <circle cx="400" cy="285" r="132" fill="${accent}" opacity="0.15"/>
  <text x="400" y="330" font-size="140" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
</svg>`;
}

async function main() {
  const jsonPath = process.argv[2];
  if (!jsonPath || !fs.existsSync(jsonPath)) {
    console.error('❌ 請提供有效的 JSON 檔案路徑，例如：node scripts/import_story.mjs /tmp/new_story.json');
    process.exit(1);
  }

  const payload = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
  const coverDir = path.resolve('public/reading/assets/covers');
  fs.mkdirSync(coverDir, { recursive: true });

  const nextNum = getNextStoryNumber(coverDir);
  const storyId = payload.id || `story_${String(nextNum).padStart(3, '0')}`;
  const fileName = `${storyId}.png`;
  const targetPng = path.join(coverDir, fileName);
  const dbCoverPath = `/reading/assets/covers/${fileName}`;

  const svgContent = payload.cover?.svgCode || buildDefaultSvg(payload.cover || {});
  const tmpSvg = `/tmp/${storyId}_cover.svg`;
  fs.writeFileSync(tmpSvg, svgContent, 'utf-8');
  execSync(`qlmanage -t -s 800 -o /tmp "${tmpSvg}" >/dev/null 2>&1`);
  fs.renameSync(`/tmp/${storyId}_cover.svg.png`, targetPng);
  fs.unlinkSync(tmpSvg);

  const level = Number(payload.level || 2);
  await prisma.readingStory.upsert({
    where: { id: storyId },
    update: {
      level,
      cover: dbCoverPath,
      status: payload.status || 'PUBLISHED',
      publishedAt: new Date(),
    },
    create: {
      id: storyId,
      level,
      cover: dbCoverPath,
      status: payload.status || 'PUBLISHED',
      sortOrder: nextNum,
      publishedAt: new Date(),
    },
  });

  for (const [langCode, item] of Object.entries(payload.locales || {})) {
    if (!item?.title || !item?.content) continue;
    await prisma.readingStoryLocale.upsert({
      where: {
        storyId_langCode: { storyId, langCode },
      },
      update: {
        title: item.title.trim(),
        content: item.content.trim(),
        contentHash: makeHash(item.content.trim()),
        pronunciationMap: item.pronunciationMap || undefined,
        status: payload.status || 'PUBLISHED',
      },
      create: {
        storyId,
        langCode,
        title: item.title.trim(),
        content: item.content.trim(),
        contentHash: makeHash(item.content.trim()),
        pronunciationMap: item.pronunciationMap || undefined,
        status: payload.status || 'PUBLISHED',
      },
    });
  }

  console.log(`✅ 新故事匯入成功！`);
  console.log(`   - 故事 ID：${storyId}`);
  console.log(`   - 閱讀等級：Level ${level}`);
  console.log(`   - 封面路徑：${dbCoverPath}`);
  console.log(`   - 寫入語種：${Object.keys(payload.locales || {}).join(', ')}`);
}

main()
  .catch((e) => {
    console.error('❌ 匯入失敗：', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
