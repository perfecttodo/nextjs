import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const INITIAL_LEVELS = [
  {
    level: 1,
    icon: '🌱',
    titles: { hk: 'Lv.1 啟蒙故事', tw: 'Lv.1 啟蒙故事', cn: 'Lv.1 启蒙故事', en: 'Lv.1 Starter' },
    badgeBg: '#DCFCE7',
    badgeColor: '#15803D',
    sortOrder: 10
  },
  {
    level: 2,
    icon: '🌿',
    titles: { hk: 'Lv.2 成長探索', tw: 'Lv.2 成長探索', cn: 'Lv.2 成长探索', en: 'Lv.2 Explorer' },
    badgeBg: '#DBEAFE',
    badgeColor: '#1D4ED8',
    sortOrder: 20
  },
  {
    level: 3,
    icon: '🌳',
    titles: { hk: 'Lv.3 智慧寓言', tw: 'Lv.3 智慧寓言', cn: 'Lv.3 智慧寓言', en: 'Lv.3 Fables' },
    badgeBg: '#F3E8FF',
    badgeColor: '#7E22CE',
    sortOrder: 30
  },
  {
    level: 4,
    icon: '🚀',
    titles: { hk: 'Lv.4 進階閱讀', tw: 'Lv.4 進階閱讀', cn: 'Lv.4 进阶阅读', en: 'Lv.4 Advanced' },
    badgeBg: '#FFE4E6',
    badgeColor: '#BE123C',
    sortOrder: 40
  },
  {
    level: 5,
    icon: '🤝',
    titles: { hk: 'Lv.5 禮儀常識', tw: 'Lv.5 禮儀常識', cn: 'Lv.5 礼仪常识', en: 'Lv.5 Etiquette' },
    badgeBg: '#FEF3C7',
    badgeColor: '#B45309',
    sortOrder: 50
  }
];

async function main() {
  for (const lv of INITIAL_LEVELS) {
    await prisma.readingLevel.upsert({
      where: { level: lv.level },
      update: {
        icon: lv.icon,
        titles: lv.titles,
        badgeBg: lv.badgeBg,
        badgeColor: lv.badgeColor,
        sortOrder: lv.sortOrder
      },
      create: {
        level: lv.level,
        icon: lv.icon,
        titles: lv.titles,
        badgeBg: lv.badgeBg,
        badgeColor: lv.badgeColor,
        enabled: true,
        sortOrder: lv.sortOrder
      }
    });
  }
  console.log('✅ 已成功將 Lv.1 ~ Lv.5 初始等級資料寫入 reading_cms_levels 資料表！');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
