import { PrismaClient } from '@prisma/client';
import { publishDbToStaticJson } from '../src/lib/reading-cms';

const prisma = new PrismaClient();

async function main() {
  const locales = await prisma.readingStoryLocale.findMany({
    where: { story: { level: 5 } },
  });

  let fixed = 0;
  for (const loc of locales) {
    const title = String(loc.title || '').trim();
    const lines = String(loc.content || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1) {
      const firstClean = lines[0].replace(/[。！？.!?]+$/, '').trim();
      if (firstClean === title) {
        const nextContent = lines.slice(1).join('\n');
        await prisma.readingStoryLocale.update({
          where: { id: loc.id },
          data: { content: nextContent },
        });
        fixed++;
      }
    }
  }

  await publishDbToStaticJson({ forceRebuildAll: true });
  console.log(`✅ 已清理 Level 5 共 ${fixed} 條語種正文中的重複標題，並已同步更新靜態 JSON！`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
