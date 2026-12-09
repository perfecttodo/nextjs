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
    const m = waRaw.match(/([a-f0-9]{8,32})(?:\.mp3)?$/i);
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
export async function compilePlainTextToCompactTokens(
  content: string,
  langCode: string,
  totalAudioSec?: number
): Promise<unknown[]> {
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
    if (line.includes("|")) {
      const segs = line.split("|").map((s) => s.trim()).filter(Boolean);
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

    // 計算均匀時間戳（若外部 TTS 管線已提供精準時間戳則可直接透過 tokens 覆寫）
  const playableUnits = rawUnits.filter((u) => !u.isBreak);
  const estTotal = totalAudioSec && totalAudioSec > 0 ? totalAudioSec : Math.max(3, playableUnits.length * 0.42);
  let cursor = 0.15;
  const step = playableUnits.length > 0 ? (estTotal - 0.3) / playableUnits.length : 0.4;

  const compact: unknown[] = [];
  for (const u of rawUnits) {
    if (u.isBreak) {
      compact.push([0]);
      continue;
    }
    const dur = u.isPunct ? 0.08 : Math.max(0.18, step);
    const st = Number(cursor.toFixed(3));
    const ed = Number((cursor + dur).toFixed(3));
    compact.push([u.text || "", st, ed, st, ed, u.wa || "", u.isPunct ? 1 : 0]);
    cursor += u.isPunct ? 0.05 : dur;
  }
  return compact;
}

/** 增量發布：將資料庫中所有 PUBLISHED 的故事與語言版本輸出為靜態 v2.0 JSON */
export async function publishDbToStaticJson(options?: { forceRebuildAll?: boolean }) {
  const dbLevels = await prisma.readingLevel.findMany({
    where: { enabled: true },
    orderBy: [{ sortOrder: "asc" }, { level: "asc" }],
  }).catch(() => []);
  if (dbLevels.length > 0) {
    await atomicWriteJson(
      path.join(STORIES_DIR, "levels.json"),
      dbLevels.map((l) => ({
        level: l.level,
        icon: l.icon,
        titles: l.titles,
        badgeBg: l.badgeBg,
        badgeColor: l.badgeColor,
        sortOrder: l.sortOrder,
      }))
    );
  }

  await fs.mkdir(STORIES_DIR, { recursive: true });

  const enabledLangs = await prisma.readingLanguage.findMany({
    where: { enabled: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });
  const enabledLangMap = new Map(enabledLangs.map((l) => [l.code, l]));

  const stories = await prisma.readingStory.findMany({
    where: { status: "PUBLISHED" },
    include: {
      locales: {
        where: { status: "PUBLISHED" },
      },
    },
    orderBy: [{ level: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
  });

  const indexList: Record<string, unknown>[] = [];
  const activeFiles = new Set<string>(["stories.json", "languages.json", "manifest.json", "level_1.json", "level_2.json", "level_3.json", "level_4.json"]);
  let compiledTracks = 0;
  let skippedTracks = 0;

  for (const st of stories) {
    // 僅保留全站語言已啟用且該故事語言版本為 PUBLISHED 的軌道
    const validLocales = st.locales
      .filter((loc) => enabledLangMap.has(loc.langCode))
      .sort((a, b) => (enabledLangMap.get(a.langCode)?.sortOrder ?? 99) - (enabledLangMap.get(b.langCode)?.sortOrder ?? 99));

    if (validLocales.length === 0) continue;

    const availableLangCodes: string[] = [];
    const versionHashes: Record<string, string> = {};
    const titlesByLang: Record<string, string> = {};

    for (const loc of validLocales) {
      const langMeta = enabledLangMap.get(loc.langCode)!;
      const trackFileName = `${st.id}_${loc.langCode}.json`;
      const trackFilePath = path.join(STORIES_DIR, trackFileName);
      const curHash = loc.contentHash || calcContentHash(loc.content);

      availableLangCodes.push(loc.langCode);
      versionHashes[loc.langCode] = curHash.slice(0, 8);
      titlesByLang[loc.langCode] = loc.title;
      activeFiles.add(trackFileName);

      // 增量判斷：若磁碟已存在該軌道檔、內容哈希一致且未強制全量重編譯，則直接保留現有精準時間戳檔案
      let needWriteTrack = Boolean(options?.forceRebuildAll);
      if (!needWriteTrack) {
        try {
          const existingRaw = JSON.parse(await fs.readFile(trackFilePath, "utf-8"));
          if (existingRaw?._hash && existingRaw._hash !== curHash) {
            needWriteTrack = true;
          }
        } catch {
          needWriteTrack = true;
        }
      }

      if (needWriteTrack) {
        const tokens = await compilePlainTextToCompactTokens(loc.content, loc.langCode);
        const trackPayload = {
          _v: 3,
          _hash: curHash,
          lang: langMeta.bcp47,
          audioUrl: path.basename(loc.audioUrl || `${st.id}_${loc.langCode}.mp3`),
          exactAudioUrl: path.basename(loc.exactAudioUrl || `${st.id}_${loc.langCode}_exact.mp3`),
          tokens,
        };
        await atomicWriteJson(trackFilePath, trackPayload);
        if (!loc.contentHash) {
          await prisma.readingStoryLocale.update({
            where: { id: loc.id },
            data: { contentHash: curHash },
          });
        }
        compiledTracks++;
      } else {
        skippedTracks++;
      }
    }

    // 組裝輕量主檔 story_xxx.json（動態展開各語言標題，不寫死語種）
    const primaryTitle = titlesByLang["hk"] || validLocales[0].title;
    const mainFileName = `${st.id}.json`;
    activeFiles.add(mainFileName);

    const metaPayload: Record<string, unknown> = {
      id: st.id,
      level: st.level,
      titles: titlesByLang,
      cover: path.basename(st.cover),
      langs: availableLangCodes,
      v: versionHashes,
    };

    await atomicWriteJson(path.join(STORIES_DIR, mainFileName), metaPayload);
    indexList.push({
      ...metaPayload,
      url: `./stories/${mainFileName}`,
    });
  }

  // 清理已下架（DRAFT）或刪除故事/語言的殘留靜態 JSON
  const diskFiles = await fs.readdir(STORIES_DIR);
  for (const fn of diskFiles) {
    if (fn.endsWith(".json") && !activeFiles.has(fn)) {
      await fs.unlink(path.join(STORIES_DIR, fn)).catch(() => {});
    }
  }

  await atomicWriteJson(path.join(STORIES_DIR, "stories.json"), indexList);
  for (const lv of [1, 2, 3, 4]) {
    const lvItems = indexList.filter((it) => Number(it.level) === lv);
    await atomicWriteJson(path.join(STORIES_DIR, `level_${lv}.json`), lvItems);
  }
  await atomicWriteJson(
    path.join(STORIES_DIR, "languages.json"),
    enabledLangs.map((l) => ({ code: l.code, label: l.label, bcp47: l.bcp47 }))
  );
  const manifest = { ver: Date.now(), storiesCount: indexList.length, compiledTracks, skippedTracks };
  await atomicWriteJson(path.join(STORIES_DIR, "manifest.json"), manifest);

  return manifest;
}
