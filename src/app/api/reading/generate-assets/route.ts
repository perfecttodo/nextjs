import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { prisma } from '@/lib/prisma';
import { publishDbToStaticJson } from '@/lib/reading-cms';
import { synthesizeWithNodeEdgeTts } from '@/lib/edge-tts-node';

const execFileAsync = promisify(execFile);

const DEFAULT_VOICES: Record<string, string> = {
  hk: 'zh-HK-HiuGaaiNeural',
  tw: 'zh-TW-HsiaoChenNeural',
  cn: 'zh-CN-XiaoxiaoNeural',
  en: 'en-US-JennyNeural'
};

const MAC_PROFILES: Record<string, { voice: string; rateMul?: number; pitchFilter?: string }> = {
  'zh-HK-HiuGaaiNeural': { voice: 'Sinji', rateMul: 1.0 },
  'zh-HK-HiuMaanNeural': { voice: 'Sinji', rateMul: 1.06, pitchFilter: 'asetrate=22050*1.08,aresample=22050' },
  'zh-HK-WanLungNeural': { voice: 'Aasing', rateMul: 0.96, pitchFilter: 'asetrate=22050*0.84,aresample=22050' },
  'zh-TW-HsiaoChenNeural': { voice: 'Meijia', rateMul: 1.0 },
  'zh-TW-HsiaoYuNeural': { voice: 'Meijia', rateMul: 1.08, pitchFilter: 'asetrate=22050*1.12,aresample=22050' },
  'zh-TW-YunJheNeural': { voice: 'Meijia', rateMul: 0.95, pitchFilter: 'asetrate=22050*0.80,aresample=22050' },
  'zh-CN-XiaoxiaoNeural': { voice: 'Tingting', rateMul: 1.0 },
  'zh-CN-XiaoyiNeural': { voice: 'Tingting', rateMul: 1.08, pitchFilter: 'asetrate=22050*1.15,aresample=22050' },
  'zh-CN-YunxiNeural': { voice: 'Tingting', rateMul: 0.96, pitchFilter: 'asetrate=22050*0.80,aresample=22050' },
  'en-US-JennyNeural': { voice: 'Samantha', rateMul: 1.0 },
  'en-US-AnaNeural': { voice: 'Junior', rateMul: 1.05, pitchFilter: 'asetrate=22050*1.12,aresample=22050' },
  'en-US-GuyNeural': { voice: 'Daniel', rateMul: 0.96 }
};

async function synthesizeMp3(text: string, langKey: string, outMp3: string, rateScale = 1.0, customVoice?: string, engine = 'auto'): Promise<string> {
  const cleanText = text.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanText) return 'empty';
  const edgeVoice = customVoice || DEFAULT_VOICES[langKey] || DEFAULT_VOICES.hk;

  if (engine === 'auto' || engine === 'edge') {
    try {
      await synthesizeWithNodeEdgeTts(cleanText, edgeVoice, outMp3, rateScale);
      if (fs.existsSync(outMp3) && fs.statSync(outMp3).size > 200) {
        return `Next.js Edge-TTS (${edgeVoice})`;
      }
    } catch (e: any) {
      if (engine === 'edge') throw new Error(`Next.js Edge-TTS 失敗：${e?.message || e}`);
    }
  }

  const prof = MAC_PROFILES[edgeVoice] || { voice: langKey === 'en' ? 'Samantha' : (langKey === 'cn' ? 'Tingting' : (langKey === 'tw' ? 'Meijia' : 'Sinji')) };
  const tmpAiff = `${outMp3}.tmp.aiff`;
  const wpm = String(Math.round((langKey === 'en' ? 165 : 190) * rateScale * (prof.rateMul || 1.0)));

  try {
    try {
      await execFileAsync('say', ['-v', prof.voice, '-r', wpm, '-o', tmpAiff, cleanText]);
    } catch {
      const fb = langKey === 'en' ? 'Samantha' : (langKey === 'cn' ? 'Tingting' : (langKey === 'tw' ? 'Meijia' : 'Sinji'));
      await execFileAsync('say', ['-v', fb, '-r', wpm, '-o', tmpAiff, cleanText]);
    }
    const ffArgs = ['-y', '-i', tmpAiff];
    if (prof.pitchFilter) ffArgs.push('-af', prof.pitchFilter);
    ffArgs.push('-codec:a', 'libmp3lame', '-qscale:a', '5', outMp3);
    await execFileAsync('ffmpeg', ffArgs);
    return `macOS Say (${prof.voice}${prof.pitchFilter ? ' + 調音' : ''})`;
  } finally {
    if (fs.existsSync(tmpAiff)) fs.unlinkSync(tmpAiff);
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const voicesMap: Record<string, string> = Object.assign({}, DEFAULT_VOICES, body.voices || {});
    const engine = String(body.engine || 'auto');

    if (body.previewText) {
      const defaultLangRow = body.lang ? null : await prisma.readingLanguage.findFirst({ where: { enabled: true }, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }], select: { code: true } });
      const langKey = String(body.lang || defaultLangRow?.code || 'hk');
      const sampleText = String(body.previewText).replace(/\|/g, langKey === 'en' ? ' ' : '').trim().slice(0, 120);
      if (!sampleText) return NextResponse.json({ ok: false, error: '試聽文本為空' }, { status: 400 });
      const tmpMp3 = path.join('/tmp', `tts_preview_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp3`);
      try {
        const used = await synthesizeMp3(sampleText, langKey, tmpMp3, 1.0, body.voice || voicesMap[langKey], engine);
        const buf = fs.readFileSync(tmpMp3);
        return NextResponse.json({ ok: true, engine: used, audioBase64: `data:audio/mpeg;base64,${buf.toString('base64')}` });
      } finally {
        if (fs.existsSync(tmpMp3)) fs.unlinkSync(tmpMp3);
      }
    }

    const level = body.level ? Number(body.level) : undefined;
    const storyId = body.storyId ? String(body.storyId) : undefined;
    const mode = body.mode === 'all' ? 'all' : 'missing';
    const audioDir = path.join(process.cwd(), 'public/reading/assets/audio');
    const wordsDir = path.join(process.cwd(), 'public/reading/assets/words');
    fs.mkdirSync(audioDir, { recursive: true });
    fs.mkdirSync(wordsDir, { recursive: true });

    if (!storyId && !level) { await publishDbToStaticJson({ forceRebuildAll: mode === 'all' }); }

    if (body.storyId !== undefined && !storyId) {
      return NextResponse.json({ ok: false, error: "請先儲存故事後再生成本篇音頻" }, { status: 400 });
    }
    const stories = await prisma.readingStory.findMany({
      where: { ...(level ? { level } : {}), ...(storyId ? { id: storyId } : {}) },
      include: { locales: true }
    });


    // 載入全域發音糾音字典（若為空則自動初始化常見繁體多音字規則如「帶著 -> 带着」）
    const existingRuleCount = await prisma.readingPronunciationRule.count();
    if (existingRuleCount === 0) {
      const seedRules = [
        { langCode: "tw", sourceText: "帶著", targetText: "带着", note: "避免繁體「著」誤讀" },
        { langCode: "tw", sourceText: "看著", targetText: "看着", note: "助詞輕聲 zhe" },
        { langCode: "tw", sourceText: "笑著", targetText: "笑着", note: "助詞輕聲 zhe" },
        { langCode: "tw", sourceText: "走著", targetText: "走着", note: "助詞輕聲 zhe" },
        { langCode: "tw", sourceText: "拿著", targetText: "拿着", note: "助詞輕聲 zhe" },
        { langCode: "tw", sourceText: "背著", targetText: "背着", note: "助詞輕聲 zhe" },
      ];
      for (const r of seedRules) {
        await prisma.readingPronunciationRule.upsert({
          where: { langCode_sourceText: { langCode: r.langCode, sourceText: r.sourceText } },
          update: {},
          create: r,
        }).catch(() => {});
      }
    }
    const globalPronRules = await prisma.readingPronunciationRule.findMany({
      where: { enabled: true },
    });

    function applyPronunciationRules(inputText: string, lang: string, localOverrides?: unknown): string {
      let out = String(inputText || "");
      if (!out) return out;
      const merged = new Map<string, string>();
      // 先載入全域啟用規則（先通用 "*" 再指定語種）
      for (const r of globalPronRules) {
        if (r.langCode === "*" || r.langCode === lang) {
          merged.set(r.sourceText, r.targetText);
        }
      }
      // 再疊加單篇故事手工覆蓋（優先級最高）
      if (localOverrides && typeof localOverrides === "object" && !Array.isArray(localOverrides)) {
        for (const [k, v] of Object.entries(localOverrides as Record<string, unknown>)) {
          if (k && typeof v === "string" && v.trim()) {
            merged.set(k.trim(), v.trim());
          }
        }
      }
      // 按詞長降序替換，避免短詞破壞長詞
      const sortedPairs = Array.from(merged.entries()).sort((a, b) => b[0].length - a[0].length);
      for (const [src, tgt] of sortedPairs) {
        out = out.split(src).join(tgt);
      }
      return out;
    }

    let generatedAudioCount = 0;
    let generatedWordCount = 0;
    let lastEngine = engine === 'mac' ? 'macOS Say' : 'Next.js Edge-TTS';
    const targetKeys = new Set<string>();

    for (const st of stories) {
      for (const loc of st.locales) {
        const langKey = loc.langCode;
        const rawContent = String(loc.content || '');
        let cleanFullText = rawContent.replace(/\|/g, langKey === 'en' ? ' ' : '').trim();
        const cleanTitle = String(loc.title || '').replace(/\|/g, '').trim();
        if (cleanTitle && cleanFullText) {
          const firstLine = cleanFullText.split(/\r?\n/)[0].replace(/[，。！？,.!?\s]/g, '');
          const normTitle = cleanTitle.replace(/[，。！？,.!?\s]/g, '');
          if (firstLine !== normTitle && !firstLine.startsWith(normTitle)) {
            cleanFullText = `${cleanTitle}${langKey === 'en' ? '. ' : '。 '}${cleanFullText}`;
          }
        }
        if (!cleanFullText) continue;

        if (storyId || level) {
          rawContent
            .split(/[\r\n|，。！？；：「」『』（）《》、,.!?;:'"()\[\]\-—…\s]+/)
            .map((w) => w.trim())
            .filter(Boolean)
            .forEach((w) => targetKeys.add(`${langKey}:${w.toLowerCase()}`));
        }

        const audioFileName = loc.audioUrl || `${st.id}_${langKey}.mp3`;
        const exactFileName = loc.exactAudioUrl || `${st.id}_${langKey}_exact.mp3`;
        const normalMp3 = path.join(audioDir, audioFileName);
        const exactMp3 = path.join(audioDir, exactFileName);

        if (mode === 'all' || !fs.existsSync(normalMp3) || fs.statSync(normalMp3).size <= 200) {
          const ttsReadyText = applyPronunciationRules(cleanFullText, langKey, loc.pronunciationMap);
          lastEngine = await synthesizeMp3(ttsReadyText, langKey, normalMp3, 1.0, voicesMap[langKey], engine);
          generatedAudioCount++;
        }
        if (mode === 'all' || !fs.existsSync(exactMp3) || fs.statSync(exactMp3).size <= 200) {
          const ttsReadyExactText = applyPronunciationRules(cleanFullText, langKey, loc.pronunciationMap);
          lastEngine = await synthesizeMp3(ttsReadyExactText, langKey, exactMp3, 0.78, voicesMap[langKey], engine);
          generatedAudioCount++;
        }
        if (!loc.audioUrl || !loc.exactAudioUrl) {
          await prisma.readingStoryLocale.update({
            where: { id: loc.id },
            data: { audioUrl: audioFileName, exactAudioUrl: exactFileName }
          });
        }
      }
    }

    const wordRecords: Awaited<ReturnType<typeof prisma.readingWordAudio.findMany>> = [];
    if (storyId || level) {
      if (targetKeys.size > 0) {
        const allW = await prisma.readingWordAudio.findMany();
        for (const wr of allW) {
          if (targetKeys.has(`${wr.langCode}:${wr.word.toLowerCase()}`)) wordRecords.push(wr);
        }
      }
    } else {
      wordRecords.push(...(await prisma.readingWordAudio.findMany()));
    }
    for (const wr of wordRecords) {
      const wordMp3 = path.join(wordsDir, `${wr.audioHash}.mp3`);
      if (mode === 'all' || !fs.existsSync(wordMp3)) {
        lastEngine = await synthesizeMp3(wr.word, wr.langCode, wordMp3, 0.92, voicesMap[wr.langCode], engine);
        generatedWordCount++;
      }
    }

    await publishDbToStaticJson(storyId ? { storyIds: [storyId] } : (level ? { storyIds: stories.map((s) => s.id) } : { forceRebuildAll: mode === 'all' }));
    const debugInfo = { targetStoryId: storyId ?? null, targetLevel: level ?? null, mode, matchedStoryIds: stories.map((s) => s.id), checkedWordsCount: wordRecords.length };
    return NextResponse.json({ ok: true, engine: lastEngine, storiesCount: stories.length, generatedAudioCount, generatedWordCount, debug: debugInfo });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
