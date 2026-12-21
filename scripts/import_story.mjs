import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const prisma = new PrismaClient();

function makeHash(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

const AUTO_MERGE_WORDS = [
  '外婆', '婆婆', '小女孩', '小男孩', '小朋友', '生病', '回答', '挽著', '提著', '抱著',
  '森林', '開心', '快樂', '難過', '害怕', '勇敢', '聰明', '善良', '朋友', '一起',
  '早上', '早晨', '晚上', '今天', '明天', '昨天', '從前', '以后', '以後', '突然',
  '發現', '決定', '準備', '開始', '結束', '最後', '終於', '因為', '所以', '但是',
  '如果', '雖然', '而且', '或者', '什麼', '怎麼', '為什麼', '哪裡', '這裡', '那裡',
  '一個', '一隻', '一條', '一朵', '一棵', '一片', '一點', '一下', '一會兒',
  '媽媽', '爸爸', '爺爺', '奶奶', '哥哥', '姐姐', '弟弟', '妹妹', '老師', '同學'
];

function sanitizeSegmentedText(text, langCode) {
  let res = text.trim();
  if (['tw', 'cn', 'hk'].includes(langCode)) {
    for (const word of AUTO_MERGE_WORDS) {
      const spaced = word.split('').join('\\s+');
      res = res.replace(new RegExp(spaced, 'g'), word);
    }
  }
  res = res
    .split('\n')
    .map((line) =>
      line
        .replace(/([，。！？：；、「」『』（）,.!?:;"、])/g, ' $1 ')
        .replace(/[ \t]+/g, ' ')
        .trim()
    )
    .join('\n');
  return res;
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

async function importOneStory(payload, coverDir, existingTitleSet) {
  const rawTwTitle = payload.locales?.tw?.title || '';
  const cleanNewTitle = rawTwTitle.replace(/\s+/g, '');

  if (!payload.id && cleanNewTitle && existingTitleSet.has(cleanNewTitle)) {
    console.warn(`⚠️ 跳過重複故事：《${cleanNewTitle}》已存在於數據庫中！`);
    return null;
  }

  const nextNum = getNextStoryNumber(coverDir);
  const storyId = payload.id || `story_${String(nextNum).padStart(3, '0')}`;
  const fileName = `${storyId}.png`;
  const targetPng = path.join(coverDir, fileName);
  const dbCoverPath = `/reading/assets/covers/${fileName}`;

  let svgContent = payload.cover?.svgCode || buildDefaultSvg(payload.cover || {});
  svgContent = svgContent.replace(/http:\/\/w3\.org/g, 'http://w3.org');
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
    const cleanTitle = sanitizeSegmentedText(item.title, langCode);
    const cleanContent = sanitizeSegmentedText(item.content, langCode);
    await prisma.readingStoryLocale.upsert({
      where: {
        storyId_langCode: { storyId, langCode },
      },
      update: {
        title: cleanTitle,
        content: cleanContent,
        contentHash: makeHash(cleanContent),
        pronunciationMap: item.pronunciationMap || undefined,
        status: payload.status || 'PUBLISHED',
      },
      create: {
        storyId,
        langCode,
        title: cleanTitle,
        content: cleanContent,
        contentHash: makeHash(cleanContent),
        pronunciationMap: item.pronunciationMap || undefined,
        status: payload.status || 'PUBLISHED',
      },
    });
  }

  if (cleanNewTitle) existingTitleSet.add(cleanNewTitle);
  console.log(`✅ [${storyId}] 《${cleanNewTitle}》（Level ${level}）寫入成功｜封面：${dbCoverPath}`);
  return storyId;
}

async function main() {
  const jsonPath = process.argv[2];
  if (!jsonPath || !fs.existsSync(jsonPath)) {
    console.error('❌ 請提供有效的 JSON 檔案路徑，例如：node scripts/import_story.mjs /tmp/batch_stories.json');
    process.exit(1);
  }

  const rawData = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
  const items = Array.isArray(rawData) ? rawData : (rawData.stories || [rawData]);

  const coverDir = path.resolve('public/reading/assets/covers');
  fs.mkdirSync(coverDir, { recursive: true });

  const existingLocales = await prisma.readingStoryLocale.findMany({
    where: { langCode: 'tw' },
    select: { title: true },
  });
  const existingTitleSet = new Set(existingLocales.map((l) => l.title.replace(/\s+/g, '')));

  let successCount = 0;
  for (const item of items) {
    const res = await importOneStory(item, coverDir, existingTitleSet);
    if (res) successCount++;
  }

  console.log(`\n🎉 批量處理完成！本次共成功寫入 ${successCount} / ${items.length} 篇故事。`);
}

main()
  .catch((e) => {
    console.error('❌ 匯入失敗：', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
