import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const prisma = new PrismaClient();

async function main() {
  const storiesDir = path.resolve('public/reading/stories');
  const level5Path = path.join(storiesDir, 'level_5.json');
  const metaList = JSON.parse(fs.readFileSync(level5Path, 'utf8'));

  // 確保語言主檔存在
  const langs = [
    { code: 'hk', label: '粵語 (港澳繁)', bcp47: 'zh-HK', sortOrder: 1 },
    { code: 'tw', label: '國語 (台灣繁)', bcp47: 'zh-TW', sortOrder: 2 },
    { code: 'cn', label: '普通話 (簡體)', bcp47: 'zh-CN', sortOrder: 3 },
    { code: 'en', label: 'English', bcp47: 'en-US', sortOrder: 4 }
  ];
  for (const lg of langs) {
    await prisma.readingLanguage.upsert({
      where: { code: lg.code },
      update: {},
      create: lg
    });
  }

  let storyCount = 0;
  let wordCount = 0;

  for (let i = 0; i < metaList.length; i++) {
    const meta = metaList[i];
    await prisma.readingStory.upsert({
      where: { id: meta.id },
      update: {
        level: 5,
        cover: meta.cover,
        status: 'PUBLISHED',
        sortOrder: 46 + i
      },
      create: {
        id: meta.id,
        level: 5,
        cover: meta.cover,
        status: 'PUBLISHED',
        sortOrder: 46 + i,
        publishedAt: new Date()
      }
    });
    storyCount++;

    for (const lg of langs) {
      const trackFile = path.join(storiesDir, `${meta.id}_${lg.code}.json`);
      if (!fs.existsSync(trackFile)) continue;
      const track = JSON.parse(fs.readFileSync(trackFile, 'utf8'));
      const tokens = Array.isArray(track.tokens) ? track.tokens : [];

      const content = tokens
        .map((tk: unknown) => {
          if (!Array.isArray(tk)) return '';
          if (tk.length === 1 && tk[0] === 0) return '\n';
          return String(tk[0] || '');
        })
        .join(lg.code === 'en' ? ' ' : '')
        .replace(/\s+([.,!?])/g, '$1')
        .trim();

      const contentHash = crypto.createHash('md5').update(content).digest('hex');

      await prisma.readingStoryLocale.upsert({
        where: { storyId_langCode: { storyId: meta.id, langCode: lg.code } },
        update: {
          title: meta.titles[lg.code] || meta.titles.hk,
          content,
          status: 'PUBLISHED',
          contentHash,
          audioUrl: track.audioUrl,
          exactAudioUrl: track.exactAudioUrl
        },
        create: {
          storyId: meta.id,
          langCode: lg.code,
          title: meta.titles[lg.code] || meta.titles.hk,
          content,
          status: 'PUBLISHED',
          contentHash,
          audioUrl: track.audioUrl,
          exactAudioUrl: track.exactAudioUrl
        }
      });

      for (const tk of tokens) {
        if (!Array.isArray(tk) || tk.length < 6 || !tk[5]) continue;
        const word = String(tk[0] || '').trim();
        const audioHash = String(tk[5]);
        if (!word) continue;
        await prisma.readingWordAudio.upsert({
          where: { langCode_word: { langCode: lg.code, word } },
          update: { audioHash },
          create: { langCode: lg.code, word, audioHash }
        });
        wordCount++;
      }
    }
  }

  console.log(`✅ 已成功將 Level 5 共 ${storyCount} 篇四語故事與 ${wordCount} 筆字詞紀錄寫入 PostgreSQL 資料庫！`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
