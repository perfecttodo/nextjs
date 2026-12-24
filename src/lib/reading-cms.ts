import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

export const STORIES_DIR = path.join(process.cwd(), "public", "reading", "stories");

export function calcContentHash(text: string): string {
  return crypto.createHash("sha256").update(text.trim()).digest("hex").slice(0, 12);
}

/** 原子寫入 JSON（先寫暫存檔再 rename，確保前台讀取絕不會讀到半截檔案） */
async function atomicWriteJson(filePath: string, data: unknown) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await fs.writeFile(tmpPath, JSON.stringify(data), "utf-8");
  await fs.rename(tmpPath, filePath);
}

/** 將標準物件 Token 或 v2 緊湊陣列統一規範化為 v2 緊湊 Tuple 陣列 */
export function normalizeToCompactTokens(tokens: unknown[]): unknown[] {
  if (!Array.isArray(tokens)) return [];
  return tokens.map((tk: any) => {
    if (Array.isArray(tk)) return tk;
    if (tk && tk.isBreak) return;

    const txt = String(tk?.text ?? "");
    const st = Number(Number(tk?.start ?? 0).toFixed(3));
    const ed = Number(Number(tk?.end ?? 0).toFixed(3));
    const est = Number(Number(tk?.exactStart ?? st).toFixed(3));
    const eed = Number(Number(tk?.exactEnd ?? ed).toFixed(3));

    const waRaw = String(tk?.wordAudio ?? "");
    const m = waRaw.match(/((?:[a-z]{2,5}\/)?[a-f0-9]{8,32})(?:\.mp3)?$/i);
    const waCompact = m ? m[1] : waRaw;
    const isPunct = tk?.isPunct ? 1 : 0;

    const diffs: Record<string, string> = {};
    if (tk?.text_hk !== undefined && tk.text_hk !== txt) diffs.hk = tk.text_hk;
    if (tk?.text_tw !== undefined && tk.text_tw !== txt) diffs.tw = tk.text_tw;
    if (tk?.text_cn !== undefined && tk.text_cn !== txt) diffs.cn = tk.text_cn;

    const row: unknown[] = [txt, st, ed, est, eed, waCompact, isPunct];
    if (Object.keys(diffs).length > 0) row.push(diffs);
    return row;
  });
}

/** 將純文本正文編譯為 v2.0 緊湊詞元陣列（自動查詢 ReadingWordAudio 字典複用單詞點讀 MP3） */
function loadAlignedTokensFile(mp3FilePath?: string): unknown[] | null {
  if (!mp3FilePath) return null;
  try {
    const alignPath = `${mp3FilePath}.align.json`;
    const raw = require("fs").readFileSync(alignPath, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function compilePlainTextToCompactTokens(rawContent: string, langCode: string, totalAudioSec?: number, title?: string, mp3Path?: string): Promise<unknown[]> {
  let content = String(rawContent || "").replace(/\r\n/g, "\n").trim();
  const cleanTitle = String(title || "").replace(/\|/g, "").trim();
  if (cleanTitle && content) {
    const firstLine = content.split("\n")[0].replace(/[|，。！？,.!?\s]/g, "").trim();
    const normTitle = cleanTitle.replace(/[|，。！？,.!?\s]/g, "").trim();
    if (firstLine !== normTitle && !firstLine.startsWith(normTitle)) {
      content = `${cleanTitle}\n${content}`;
    }
  }
  const preAligned = loadAlignedTokensFile(mp3Path);
  if (preAligned) return preAligned;

  const wordRows = await prisma.readingWordAudio.findMany({
    where: { langCode },
    select: { word: true, audioHash: true },
  });
  const wordMap = new Map(wordRows.map((w) => [w.word, w.audioHash]));
  // 按詞長降序排列以支援中文最大正向匹配分詞
  const sortedDictWords = Array.from(wordMap.keys()).sort((a, b) => b.length - a.length);

  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rawUnits: Array<{ isBreak?: boolean; text?: string; isPunct?: boolean; wa?: string }> = [];

  const punctRegex = /^[，。！？；：「」『』（）《》、,.!?;:'"()\[\]\-—…]+$/;

  const newDictPairs: Array<{ word: string; hash: string }> = [];

  lines.forEach((line, lineIdx) => {
    if (lineIdx > 0) rawUnits.push({ isBreak: true });

    // 若管理員在工作台調整過分詞（含 | 分隔符），嚴格按手動分詞邊界切分
    const hasSpaceSeg = langCode !== "en" && /[ \t]/.test(content);
    if (line.includes("|") || hasSpaceSeg) {
      const segs: string[] = [];
      for (const rawChunk of line.split(/[\|\s]+/)) {
        for (const sub of rawChunk.split(/([，。！？；：「」『』（）《》、,.!?;:'"()\[\]\-—…]+)/)) {
          const st = sub.trim();
          if (st) segs.push(st);
        }
      }
      for (const seg of segs) {
        const isPunct = punctRegex.test(seg);
        let wa = "";
        if (!isPunct) {
          wa = wordMap.get(seg) || wordMap.get(seg.toLowerCase()) || "";
          if (!wa) {
            wa = crypto.createHash("md5").update(`${langCode}:${seg}`).digest("hex").slice(0, 12);
            wordMap.set(seg, wa);
            newDictPairs.push({ word: seg, hash: wa });
          }
        }
        rawUnits.push({ text: seg, isPunct, wa });
      }
      return;
    }

    if (langCode === "en") {
      // 英文按單詞與標點切分
      const parts = line.match(/[A-Za-z0-9'-]+|[.,!?;:'"()\[\]\-—…]/g) || [];
      for (const p of parts) {
        const isPunct = punctRegex.test(p);
        const wa = !isPunct ? (wordMap.get(p) || wordMap.get(p.toLowerCase()) || "") : "";
        rawUnits.push({ text: p, isPunct, wa });
      }
    } else {
      // 中文 / 日文等：優先匹配詞庫高頻詞，未命中則按單字切分
      let pos = 0;
      while (pos < line.length) {
        const ch = line[pos];
        if (/\s/.test(ch)) {
          pos++;
          continue;
        }
        if (punctRegex.test(ch)) {
          rawUnits.push({ text: ch, isPunct: true, wa: "" });
          pos++;
          continue;
        }
        let matched = "";
        for (const dw of sortedDictWords) {
          if (dw.length > 1 && line.startsWith(dw, pos)) {
            matched = dw;
            break;
          }
        }
        if (matched) {
          rawUnits.push({ text: matched, isPunct: false, wa: wordMap.get(matched) || "" });
          pos += matched.length;
        } else {
          rawUnits.push({ text: ch, isPunct: false, wa: wordMap.get(ch) || "" });
          pos++;
        }
      }
    }
  });

  if (newDictPairs.length > 0) {
    for (const item of newDictPairs) {
      await prisma.readingWordAudio.upsert({
        where: { langCode_word: { langCode, word: item.word } },
        update: {},
        create: { langCode, word: item.word, audioHash: item.hash },
      }).catch(() => {});
    }
  }

    // 計算均勻毫秒時間戳（100% 對齊 app.js hydrateCompactTrack 的 _v: 3 格式）
  const playableUnits = rawUnits.filter((u) => !u.isBreak);
  const estTotalMs = totalAudioSec && totalAudioSec > 0 ? Math.round(totalAudioSec * 1000) : Math.max(3000, playableUnits.length * 420);
  let cursorMs = 150;
  const stepMs = playableUnits.length > 0 ? (estTotalMs - 300) / playableUnits.length : 400;

  const compact: unknown[] = [];
  for (const u of rawUnits) {
    if (u.isBreak) {
      compact.push([0]);
      continue;
    }
    const durMs = u.isPunct ? 80 : Math.max(180, stepMs);
    const st = Math.round(cursorMs);
    const ed = Math.round(cursorMs + durMs);
    const waWithLang = u.isPunct || !u.wa ? "" : (u.wa.includes("/") ? u.wa : `${langCode}/${u.wa}`);
    compact.push([u.text || "", st, ed, st, ed, waWithLang]);
    cursorMs += u.isPunct ? 50 : durMs;
  }
  return compact;
}

/** 增量發布：以資料庫為唯一真相源，按需編譯目標故事並輸出分級目錄 level_x.json */
export async function publishDbToStaticJson(options?: { forceRebuildAll?: boolean; storyIds?: string[] }) {
  const targetStorySet = options?.storyIds && options.storyIds.length > 0 ? new Set(options.storyIds) : null;
  const isPartialMode = Boolean(targetStorySet && !options?.forceRebuildAll);
  await fs.mkdir(STORIES_DIR, { recursive: true });

  const enabledLangs = await prisma.readingLanguage.findMany({
    where: { enabled: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });
  const enabledLangMap = new Map(enabledLangs.map((l) => [l.code, l]));

  // 1. 查詢目標故事（局部模式只查 targetStorySet；全量模式查全庫 PUBLISHED）
  const stories = await prisma.readingStory.findMany({
    where: {
      status: "PUBLISHED",
      ...(isPartialMode ? { id: { in: Array.from(targetStorySet!) } } : {}),
    },
    include: {
      locales: {
        where: { status: "PUBLISHED" },
      },
    },
    orderBy: [{ level: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
  });

  const indexList: Record<string, unknown>[] = [];
  const activeFiles = new Set<string>(["languages.json", "levels.json", "manifest.json"]);
  const affectedLevels = new Set<number>();
  let compiledTracks = 0;
  let skippedTracks = 0;
  let updatedMainFiles = 0;

  for (const st of stories) {
    const validLocales = st.locales
      .filter((loc) => enabledLangMap.has(loc.langCode))
      .sort((a, b) => (enabledLangMap.get(a.langCode)?.sortOrder ?? 99) - (enabledLangMap.get(b.langCode)?.sortOrder ?? 99));

    if (validLocales.length === 0) continue;
    affectedLevels.add(Number(st.level));

    const availableLangCodes: string[] = [];
    let storyTrackUpdated = false;
    const versionHashes: Record<string, string> = {};
    const titlesByLang: Record<string, string> = {};
    const isTargetStory = Boolean(options?.forceRebuildAll || (targetStorySet && targetStorySet.has(st.id)));

    for (const loc of validLocales) {
      const langMeta = enabledLangMap.get(loc.langCode)!;
      const trackFileName = `${st.id}_${loc.langCode}.json`;
      const trackFilePath = path.join(STORIES_DIR, trackFileName);
      const extractRelAudio = (rawVal: string | null | undefined, fallbackRel: string) => {
        const s = String(rawVal || "").trim();
        if (!s) return fallbackRel;
        const m = s.match(/assets\/audio\/(.+)$/i);
        if (m) return m[1];
        return s.replace(/^\/+/, "");
      };
      const audioUrl = extractRelAudio(loc.audioUrl, `${loc.langCode}/${st.id}.mp3`);
      const exactAudioUrl = extractRelAudio(loc.exactAudioUrl, `${loc.langCode}/${st.id}_exact.mp3`);
      const curHash = loc.contentHash || calcContentHash(loc.content);

      availableLangCodes.push(loc.langCode);
      versionHashes[loc.langCode] = curHash.slice(0, 8);
      titlesByLang[loc.langCode] = loc.title;
      activeFiles.add(trackFileName);

      let needWriteTrack = isTargetStory;
      if (!needWriteTrack) {
        try {
          const existingRaw = JSON.parse(await fs.readFile(trackFilePath, "utf-8"));
          if (
            existingRaw?._hash !== curHash ||
            existingRaw?.audioUrl !== audioUrl ||
            existingRaw?.exactAudioUrl !== exactAudioUrl ||
            existingRaw?.lang !== langMeta.bcp47
          ) {
            needWriteTrack = true;
          }
        } catch {
          needWriteTrack = true;
        }
      }

      if (needWriteTrack) {
        const normalMp3Full = path.join(process.cwd(), "public", "reading", "assets", "audio", audioUrl);
        const tokens = await compilePlainTextToCompactTokens(loc.content, loc.langCode, undefined, loc.title, normalMp3Full);
        const trackPayload = {
          _v: 3,
          _hash: curHash,
          lang: langMeta.bcp47,
          audioUrl,
          exactAudioUrl,
          tokens,
        };
        await atomicWriteJson(trackFilePath, trackPayload);
        if (loc.contentHash !== curHash) {
          await prisma.readingStoryLocale.update({
            where: { id: loc.id },
            data: { contentHash: curHash },
          });
        }
        compiledTracks++;
        storyTrackUpdated = true;
      } else {
        skippedTracks++;
      }
    }

    const mainFileName = `${st.id}.json`;
    activeFiles.add(mainFileName);

    const metaPayload: Record<string, unknown> = {
      id: st.id,
      level: st.level,
      titles: titlesByLang,
      cover: st.cover ? path.basename(st.cover) : "",
      langs: availableLangCodes,
      v: versionHashes,
    };

    const mainFilePath = path.join(STORIES_DIR, mainFileName);
    let needWriteMain = Boolean(isTargetStory || storyTrackUpdated);
    if (!needWriteMain) {
      try {
        const oldMainRaw = await fs.readFile(mainFilePath, "utf-8");
        if (JSON.stringify(JSON.parse(oldMainRaw)) !== JSON.stringify(metaPayload)) {
          needWriteMain = true;
        }
      } catch {
        needWriteMain = true;
      }
    }
    if (needWriteMain) {
      await atomicWriteJson(mainFilePath, metaPayload);
      updatedMainFiles++;
    }

    indexList.push({
      id: st.id,
      level: st.level,
      titles: titlesByLang,
      cover: metaPayload.cover,
    });
  }

  // 2. 僅針對受影響的難度等級，直接從資料庫查詢輕量元數據重寫對應 level_x.json（不依賴舊 JSON 合併）
  let totalStoriesCount = indexList.length;
  if (isPartialMode) {
    const levelsToRebuild = Array.from(affectedLevels);
    if (levelsToRebuild.length > 0) {
      const levelStories = await prisma.readingStory.findMany({
        where: { status: "PUBLISHED", level: { in: levelsToRebuild } },
        select: {
          id: true,
          level: true,
          cover: true,
          locales: {
            where: { status: "PUBLISHED" },
            select: { langCode: true, title: true, contentHash: true, content: true },
          },
        },
        orderBy: [{ level: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
      });

      for (const lv of levelsToRebuild) {
        const lvItems: Record<string, unknown>[] = [];
        for (const st of levelStories) {
          if (Number(st.level) !== lv) continue;
          const validLocs = st.locales
            .filter((loc) => enabledLangMap.has(loc.langCode))
            .sort((a, b) => (enabledLangMap.get(a.langCode)?.sortOrder ?? 99) - (enabledLangMap.get(b.langCode)?.sortOrder ?? 99));
          if (validLocs.length === 0) continue;

          const langs: string[] = [];
          const v: Record<string, string> = {};
          const titles: Record<string, string> = {};
          for (const loc of validLocs) {
            const h = loc.contentHash || calcContentHash(loc.content);
            langs.push(loc.langCode);
            v[loc.langCode] = h.slice(0, 8);
            titles[loc.langCode] = loc.title;
          }
          lvItems.push({
            id: st.id,
            titles,
            cover: st.cover ? path.basename(st.cover) : "",
          });
        }
        await atomicWriteJson(path.join(STORIES_DIR, `level_${lv}.json`), lvItems);
      }
    }
    totalStoriesCount = await prisma.readingStory.count({ where: { status: "PUBLISHED" } });
  } else {
    const levelSet = new Set<number>(affectedLevels);
    const finalLevels = Array.from(levelSet).sort((a, b) => a - b);
    for (const lv of finalLevels) {
      activeFiles.add(`level_${lv}.json`);
      const lvItems = indexList
        .filter((it) => Number(it.level) === lv)
        .map(({ id, titles, cover }) => ({ id, titles, cover }));
      await atomicWriteJson(path.join(STORIES_DIR, `level_${lv}.json`), lvItems);
    }

    // 清理已下架（DRAFT）、刪除故事或廢除的 stories.json / levels.json 殘留檔
    const diskFiles = await fs.readdir(STORIES_DIR);
    for (const fn of diskFiles) {
      if (fn.endsWith(".json") && !activeFiles.has(fn)) {
        await fs.unlink(path.join(STORIES_DIR, fn)).catch(() => {});
      }
    }
  }

  // 自動根據資料庫中所有已發布故事的等級生成 levels.json，實現前台分級頁籤全動態擴展
  const publishedLevelRows = await prisma.readingStory.findMany({
    where: { status: "PUBLISHED" },
    select: { level: true },
    distinct: ["level"],
    orderBy: { level: "asc" },
  });
  const defaultLevelMeta: Record<number, { hk: string; cn: string; en: string }> = {
    1: { hk: "🌱 啟蒙 Lv.1", cn: "🌱 启蒙 Lv.1", en: "🌱 Lv.1 Starter" },
    2: { hk: "🌿 進階 Lv.2", cn: "🌿 进阶 Lv.2", en: "🌿 Lv.2 Growing" },
    3: { hk: "🌳 挑戰 Lv.3", cn: "🌳 挑战 Lv.3", en: "🌳 Lv.3 Explorer" },
    4: { hk: "💰 財商 Lv.4", cn: "💰 财商 Lv.4", en: "💰 Lv.4 Finance" },
    5: { hk: "🤝 禮儀 Lv.5", cn: "🤝 礼仪 Lv.5", en: "🤝 Lv.5 Manners" },
    6: { hk: "📚 學習 Lv.6", cn: "📚 学习 Lv.6", en: "📚 Lv.6 Study" },
  };
  const dynamicLevelsPayload = publishedLevelRows
    .map((r) => Number(r.level))
    .filter((lv) => Number.isInteger(lv) && lv > 0)
    .map((lv) => ({
      level: lv,
      ...(defaultLevelMeta[lv] || { hk: `📖 進階 Lv.${lv}`, cn: `📖 进阶 Lv.${lv}`, en: `📖 Lv.${lv}` }),
    }));
  await atomicWriteJson(path.join(STORIES_DIR, "levels.json"), dynamicLevelsPayload);

  await atomicWriteJson(
    path.join(STORIES_DIR, "languages.json"),
    enabledLangs.map((l) => {
        const isZh = ["hk", "tw", "cn"].includes(l.code) || String(l.bcp47 || "").toLowerCase().startsWith("zh");
        const isCjk = isZh || l.code === "ja" || String(l.bcp47 || "").toLowerCase().startsWith("ja");
        return {
          code: l.code,
          label: l.label,
          bcp47: l.bcp47,
          sortOrder: l.sortOrder,
          hasScriptVariants: isZh,
          wordJoiner: isCjk ? "" : " "
        };
      })
  );
  const manifest = { ver: Date.now(), storiesCount: totalStoriesCount, compiledTracks, skippedTracks, updatedMainFiles };
  await atomicWriteJson(path.join(STORIES_DIR, "manifest.json"), manifest);

  return manifest;
}
