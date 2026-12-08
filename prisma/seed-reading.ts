const LEVEL_FROM_FILES: Record<string, number> = {"story_001": 1, "story_002": 1, "story_003": 1, "story_004": 1, "story_013": 1, "story_014": 1, "story_019": 1, "story_020": 1, "story_025": 1, "story_026": 1, "story_031": 1, "story_005": 2, "story_006": 2, "story_007": 2, "story_008": 2, "story_015": 2, "story_016": 2, "story_021": 2, "story_022": 2, "story_027": 2, "story_028": 2, "story_029": 2, "story_032": 2, "story_033": 2, "story_009": 3, "story_010": 3, "story_011": 3, "story_012": 3, "story_017": 3, "story_018": 3, "story_023": 3, "story_024": 3, "story_030": 3, "story_034": 3, "story_035": 3, "story_036": 4, "story_037": 4, "story_038": 4, "story_039": 4, "story_040": 4, "story_041": 4, "story_042": 4, "story_043": 4, "story_044": 4, "story_045": 4};
const ORDER_FROM_FILES: Record<string, number> = {"story_001": 1, "story_002": 2, "story_003": 3, "story_004": 4, "story_013": 5, "story_014": 6, "story_019": 7, "story_020": 8, "story_025": 9, "story_026": 10, "story_031": 11, "story_005": 1, "story_006": 2, "story_007": 3, "story_008": 4, "story_015": 5, "story_016": 6, "story_021": 7, "story_022": 8, "story_027": 9, "story_028": 10, "story_029": 11, "story_032": 12, "story_033": 13, "story_009": 1, "story_010": 2, "story_011": 3, "story_012": 4, "story_017": 5, "story_018": 6, "story_023": 7, "story_024": 8, "story_030": 9, "story_034": 10, "story_035": 11, "story_036": 1, "story_037": 2, "story_038": 3, "story_039": 4, "story_040": 5, "story_041": 6, "story_042": 7, "story_043": 8, "story_044": 9, "story_045": 10};
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { prisma } from "../src/lib/prisma";

const STORIES_DIR = path.join(process.cwd(), "public", "reading", "stories");
const BACKUP_DIR = path.join(STORIES_DIR, "_backup_full_json");

const PRESET_LANGS: Record<string, { label: string; bcp47: string; sortOrder: number }> = {
  hk: { label: "粵語", bcp47: "zh-HK", sortOrder: 10 },
  tw: { label: "國語", bcp47: "zh-TW", sortOrder: 20 },
  cn: { label: "普通話", bcp47: "zh-CN", sortOrder: 30 },
  en: { label: "English", bcp47: "en-US", sortOrder: 40 },
};

function calcHash(text: string): string {
  return crypto.createHash("sha256").update(text.trim()).digest("hex").slice(0, 12);
}

function extractPlainContentAndWords(tokens: any[], langCode: string) {
  const lines: string[] = [];
  let curLine: string[] = [];
  const wordPairs: Array<{ word: string; audioHash: string }> = [];

  for (const tk of tokens) {
    if ((Array.isArray(tk) && tk.length === 1 && tk[0] === 0) || (tk && !Array.isArray(tk) && tk.isBreak)) {
      if (curLine.length > 0) {
        lines.push(langCode === "en" ? curLine.join(" ").replace(/\s+([,.!?;:'")\]])/g, "$1") : curLine.join(""));
        curLine = [];
      }
      continue;
    }
    let text = "", isPunct = false, audioHash = "";
    if (Array.isArray(tk)) {
      text = String(tk[0] ?? "");
      const m = String(tk[5] ?? "").match(/([a-f0-9]{8,32})(?:\.mp3)?$/i);
      audioHash = m ? m[1] : "";
      isPunct = Boolean(tk[6]);
    } else if (tk && typeof tk === "object") {
      text = String(tk.text ?? "");
      const m = String(tk.wordAudio ?? "").match(/([a-f0-9]{8,32})(?:\.mp3)?$/i);
      audioHash = m ? m[1] : "";
      isPunct = Boolean(tk.isPunct);
    }
    if (text) curLine.push(text);
    if (!isPunct && text && audioHash) wordPairs.push({ word: text, audioHash });
  }
  if (curLine.length > 0) {
    lines.push(langCode === "en" ? curLine.join(" ").replace(/\s+([,.!?;:'")\]])/g, "$1") : curLine.join(""));
  }
  return { content: lines.join("\n"), wordPairs };
}

async function main() {
  for (const [code, meta] of Object.entries(PRESET_LANGS)) {
    await prisma.readingLanguage.upsert({
      where: { code },
      create: { code, label: meta.label, bcp47: meta.bcp47, enabled: true, sortOrder: meta.sortOrder },
      update: {},
    });
  }

  const allFiles = await fs.readdir(STORIES_DIR);
  const mainFiles = allFiles.filter((f) => /^story_\d+\.json$/.test(f)).sort();
  const wordDedupMap = new Map<string, { langCode: string; word: string; audioHash: string }>();
  let localeCount = 0;

  for (let i = 0; i < mainFiles.length; i++) {
    const fn = mainFiles[i];
    const meta = JSON.parse(await fs.readFile(path.join(STORIES_DIR, fn), "utf-8"));
    const sid: string = meta.id || fn.replace(".json", "");
    const cover = typeof meta.cover === "string" ? path.basename(meta.cover) : `${sid}.png`;

    // 嘗試讀取備份的完整檔以補全標題與軌道
    let fullBackup: any = null;
    try { fullBackup = JSON.parse(await fs.readFile(path.join(BACKUP_DIR, fn), "utf-8")); } catch {}

    await prisma.readingStory.upsert({
      where: { id: sid },
      create: { id: sid, level: Number(LEVEL_FROM_FILES[sid] || meta.level || 1), cover, status: "PUBLISHED", sortOrder: Number(ORDER_FROM_FILES[sid] || (i + 1)), publishedAt: new Date() },
      update: { level: Number(LEVEL_FROM_FILES[sid] || meta.level || 1), cover, sortOrder: Number(ORDER_FROM_FILES[sid] || (i + 1)) },
    });

    const candidateLangs = new Set<string>(Object.keys(PRESET_LANGS));
    allFiles.forEach((f) => { const m = f.match(new RegExp(`^${sid}_([a-z0-9-]+)\\.json$`)); if (m) candidateLangs.add(m[1]); });
    if (meta.tracks) Object.keys(meta.tracks).forEach((k) => candidateLangs.add(k));
    if (fullBackup?.tracks) Object.keys(fullBackup.tracks).forEach((k) => candidateLangs.add(k));

    for (const langCode of candidateLangs) {
      let trData: any = null;
      try { trData = JSON.parse(await fs.readFile(path.join(STORIES_DIR, `${sid}_${langCode}.json`), "utf-8")); } catch {}
      if (!trData) trData = meta.tracks?.[langCode] || fullBackup?.tracks?.[langCode] || null;
      if (!trData || !Array.isArray(trData.tokens)) continue;

      const { content: rawContent, wordPairs } = extractPlainContentAndWords(trData.tokens, langCode);
      const allLines = rawContent.split("\n").map((s) => s.trim()).filter(Boolean);
      const explicitTitle =
        meta[`title_${langCode}`] ||
        fullBackup?.[`title_${langCode}`] ||
        (langCode === "hk" ? (meta.title || fullBackup?.title) : null) ||
        meta.title ||
        fullBackup?.title ||
        "";

      let localeTitle = explicitTitle;
      let content = rawContent;
      if (!localeTitle && allLines.length > 0) {
        localeTitle = allLines[0];
        content = allLines.length > 1 ? allLines.slice(1).join("\n") : rawContent;
      }
      if (!localeTitle) localeTitle = sid;
      await prisma.readingStoryLocale.upsert({
        where: { storyId_langCode: { storyId: sid, langCode } },
        create: {
          storyId: sid, langCode, title: localeTitle, content, status: "PUBLISHED", contentHash: calcHash(content),
          audioUrl: trData.audioUrl ? path.basename(trData.audioUrl) : `${sid}_${langCode}.mp3`,
          exactAudioUrl: trData.exactAudioUrl ? path.basename(trData.exactAudioUrl) : `${sid}_${langCode}_exact.mp3`,
        },
        update: {
          title: localeTitle, content, status: "PUBLISHED", contentHash: calcHash(content),
          audioUrl: trData.audioUrl ? path.basename(trData.audioUrl) : `${sid}_${langCode}.mp3`,
          exactAudioUrl: trData.exactAudioUrl ? path.basename(trData.exactAudioUrl) : `${sid}_${langCode}_exact.mp3`,
        },
      });
      localeCount++;
      wordPairs.forEach((wp) => wordDedupMap.set(`${langCode}::${wp.word}`, { langCode, word: wp.word, audioHash: wp.audioHash }));
    }
  }

  const wordRows = Array.from(wordDedupMap.values());
  if (wordRows.length > 0) await prisma.readingWordAudio.createMany({ data: wordRows, skipDuplicates: true });
  console.log(`✅ 補全匯入完成！共寫入 ${localeCount} 個語言版本標題與正文、${wordRows.length} 個單詞音頻！`);
}

main().finally(() => prisma.$disconnect());
