import { NextResponse } from 'next/server';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { prisma } from '@/lib/prisma';
import { publishDbToStaticJson } from '@/lib/reading-cms';
import { synthesizeWithNodeEdgeTts } from '@/lib/edge-tts-node';
import {
  alignNaturalTrackWithRms,
  convertChineseScripts,
  encodePcmChunksToMp3,
  makeSilencePcm,
  trimWordMp3ToPcm,
} from '@/lib/audio-aligner';

const execFileAsync = promisify(execFile);

const DEFAULT_VOICES: Record<string, string> = {
  hk: 'zh-HK-HiuGaaiNeural',
  tw: 'zh-TW-HsiaoChenNeural',
  cn: 'zh-CN-XiaoxiaoNeural',
  en: 'en-US-AnaNeural',
  ja: 'ja-JP-NanamiNeural',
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
  'en-US-AnaNeural': { voice: 'Junior', rateMul: 1.05, pitchFilter: 'asetrate=22050*1.12,aresample=22050' },
  'en-US-JennyNeural': { voice: 'Samantha', rateMul: 1.0 },
  'en-US-GuyNeural': { voice: 'Daniel', rateMul: 0.96 },
};

function calcVoiceWordHash(voice: string, speakWord: string): string {
  return crypto.createHash('md5').update(`${voice}:${speakWord}`).digest('hex').slice(0, 12);
}

async function synthesizeMp3(
  text: string,
  langKey: string,
  outMp3: string,
  rateScale = 1.0,
  customVoice?: string,
  engine = 'auto'
): Promise<string> {
  const cleanText = text.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanText) return 'empty';
  const edgeVoice = customVoice || DEFAULT_VOICES[langKey] || DEFAULT_VOICES.hk;
  const ratePct = Math.round((rateScale - 1.0) * 100);
  const rateStr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`;

  if (engine === 'auto' || engine === 'edge') {
    const edgeCliPaths = ['/Users/kid/venv/bin/edge-tts', 'edge-tts'];
    for (const cli of edgeCliPaths) {
      try {
        if (cli.startsWith('/') && !fs.existsSync(cli)) continue;
        await execFileAsync(cli, ['--voice', edgeVoice, `--rate=${rateStr}`, '--text', cleanText, '--write-media', outMp3]);
        if (fs.existsSync(outMp3) && fs.statSync(outMp3).size > 200) {
          return `Edge-TTS (${edgeVoice})`;
        }
      } catch {}
    }

    try {
      await synthesizeWithNodeEdgeTts(cleanText, edgeVoice, outMp3, rateScale);
      if (fs.existsSync(outMp3) && fs.statSync(outMp3).size > 200) {
        return `Node Edge-TTS (${edgeVoice})`;
      }
    } catch (e: any) {
      if (engine === 'edge') throw new Error(`Edge-TTS 失敗：${e?.message || e}`);
    }
  }

  const prof = MAC_PROFILES[edgeVoice] || {
    voice: langKey === 'en' ? 'Samantha' : langKey === 'cn' ? 'Tingting' : langKey === 'tw' ? 'Meijia' : 'Sinji',
  };
  const tmpAiff = `${outMp3}.tmp.aiff`;
  const wpm = String(Math.round((langKey === 'en' ? 165 : 190) * rateScale * (prof.rateMul || 1.0)));

  try {
    try {
      await execFileAsync('say', ['-v', prof.voice, '-r', wpm, '-o', tmpAiff, cleanText]);
    } catch {
      const fb = langKey === 'en' ? 'Samantha' : langKey === 'cn' ? 'Tingting' : langKey === 'tw' ? 'Meijia' : 'Sinji';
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

interface ParsedUnit {
  isBreak?: boolean;
  text: string;
  isPunct: boolean;
}

function tokenizeStoryContent(title: string, content: string, langCode = 'hk'): ParsedUnit[] {
  let effectiveContent = String(content || '').trim();
  const cleanTitle = String(title || '').replace(/\|/g, '').trim();
  if (cleanTitle && effectiveContent) {
    const firstLine = effectiveContent.split(/\r?\n/)[0].replace(/[|，。！？,.!?\s]/g, '');
    const normTitle = cleanTitle.replace(/[，。！？,.!?\s]/g, '');
    if (firstLine !== normTitle && !firstLine.startsWith(normTitle)) {
      effectiveContent = `${cleanTitle}
${effectiveContent}`;
    }
  }

  const lines = effectiveContent.split(/\r?\n/);
  const units: ParsedUnit[] = [];
  const punctTest = /^[，。！？；：「」『』（）《》、,.!?;:'"()\[\]\-—…]+$/;

  lines.forEach((line, lineIdx) => {
    if (lineIdx > 0) units.push({ isBreak: true, text: '\n', isPunct: false });
    const trimmed = line.trim();
    if (!trimmed) return;

    const docHasSpaces = effectiveContent.includes('|') || (langCode !== 'en' && /[ \t]/.test(effectiveContent));
    const hasCustomSep = docHasSpaces || trimmed.includes('|') || (langCode !== 'en' && /\s/.test(trimmed));
    if (hasCustomSep) {
      const isEnTitleOrLine = /^[A-Za-z0-9\s.,!?'"()\-—…:;]+$/.test(trimmed);
    const splitPattern = isEnTitleOrLine ? /\|/ : /[\|\s]+/;
    for (const rawChunk of trimmed.split(splitPattern)) {
        for (const sub of rawChunk.split(/([，。！？；：「」『』（）《》、,.!?;:'"()\[\]\-—…]+)/)) {
          const t = sub.trim();
          if (!t) continue;
          if (punctTest.test(t)) {
            for (const ch of t) units.push({ text: ch, isPunct: true });
          } else {
            units.push({ text: t, isPunct: false });
          }
        }
      }
      return;
    }

    const Segmenter = (Intl as any).Segmenter;
    const rawChunks = trimmed.match(/[\u4e00-\u9fa5\u3400-\u4dbf\u3040-\u309f\u30a0-\u30ff\u31f0-\u31ffー]+|[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*|[^\s]/g) || [];
    for (const seg of rawChunks) {
      if (punctTest.test(seg)) {
        for (const ch of seg) units.push({ text: ch, isPunct: true });
      } else if (/^[A-Za-z0-9]/.test(seg) || typeof Segmenter !== 'function') {
        units.push({ text: seg, isPunct: false });
      } else {
        const segLocale = langCode === 'ja' ? 'ja' : (langCode === 'cn' ? 'zh-Hans' : 'zh-Hant');
        const s = new Segmenter(segLocale, { granularity: 'word' });
        for (const item of s.segment(seg)) {
          const w = String(item.segment || '').trim();
          if (w) units.push({ text: w, isPunct: false });
        }
      }
    }
  });

  return units;
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const voicesMap: Record<string, string> = Object.assign({}, DEFAULT_VOICES, body.voices || {});
    const engine = String(body.engine || 'auto');

    if (body.previewText) {
      const pText = String(body.previewText || '').trim();
      const pLang = String(body.lang || 'hk');
      const pVoice = body.voice ? String(body.voice) : voicesMap[pLang];
      const tmpMp3 = path.join(os.tmpdir(), `preview_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp3`);
      try {
        const usedEngine = await synthesizeMp3(pText, pLang, tmpMp3, 0.88, pVoice, engine);
        const b64 = fs.existsSync(tmpMp3) ? fs.readFileSync(tmpMp3).toString('base64') : '';
        return NextResponse.json({
          ok: true,
          audioBase64: b64 ? `data:audio/mpeg;base64,${b64}` : '',
          engine: usedEngine,
        });
      } finally {
        if (fs.existsSync(tmpMp3)) fs.unlinkSync(tmpMp3);
      }
    }

    const storyId = body.storyId ? String(body.storyId) : '';
    const storyIds: string[] = Array.isArray(body.storyIds) ? body.storyIds.map((x: unknown) => String(x)).filter(Boolean) : [];
    const lang = body.lang ? String(body.lang) : '';
    const level = body.level ? Number(body.level) : 0;
    const isJsonOnly = body.mode === 'json_only';
    const mode = (body.mode === 'all' || body.force === true || body.forceRebuild === true) ? 'all' : 'missing';

    const audioDir = path.join(process.cwd(), 'public', 'reading', 'assets', 'audio');
    const wordsDir = path.join(process.cwd(), 'public', 'reading', 'assets', 'words');
    fs.mkdirSync(audioDir, { recursive: true });
    fs.mkdirSync(wordsDir, { recursive: true });

    const whereStory: any = {};
    if (storyId) whereStory.id = storyId;
    else if (storyIds.length > 0) whereStory.id = { in: storyIds };
    else if (level > 0) whereStory.level = level;

    // 步驟 1 快速通道：優先秒級更新最新靜態 JSON（先清舊 .align.json 確保採用最新分詞）
    if (isJsonOnly) {
      const targetList = await prisma.readingStory.findMany({ where: whereStory, select: { id: true } });
      const ids = targetList.map((x) => x.id);
      if (ids.length > 0) {
        for (const sub of fs.readdirSync(audioDir)) {
          const subDir = path.join(audioDir, sub);
          if (fs.statSync(subDir).isDirectory()) {
            for (const f of fs.readdirSync(subDir)) {
              if (f.endsWith('.align.json') && ids.some((id) => f.startsWith(id))) {
                fs.unlinkSync(path.join(subDir, f));
              }
            }
          }
        }
        await publishDbToStaticJson({ forceRebuildAll: false, storyIds: ids });
      }
      return NextResponse.json({
        ok: true,
        mode: 'json_only',
        storiesCount: ids.length,
        generatedAudioCount: 0,
        generatedWordCount: 0,
        engine: 'JSON-FastSync',
      });
    }

    const stories = await prisma.readingStory.findMany({
      where: whereStory,
      include: {
        locales: lang ? { where: { langCode: lang } } : true,
      },
      orderBy: [{ level: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    });

    const globalPronRules = await prisma.readingPronunciationRule.findMany({
      where: { enabled: true },
    });

    function applyPronunciationRules(inputText: string, langCode: string, localOverrides?: unknown): string {
      let out = String(inputText || '');
      if (!out) return out;
      const merged = new Map<string, string>();
      for (const r of globalPronRules) {
        if (r.langCode === '*' || r.langCode === langCode) {
          merged.set(r.sourceText, r.targetText);
        }
      }
      if (localOverrides && typeof localOverrides === 'object' && !Array.isArray(localOverrides)) {
        for (const [k, v] of Object.entries(localOverrides as Record<string, unknown>)) {
          if (k && typeof v === 'string' && v.trim()) {
            merged.set(k.trim(), v.trim());
          }
        }
      }
      const sortedPairs = Array.from(merged.entries()).sort((a, b) => b[0].length - a[0].length);
      for (const [src, tgt] of sortedPairs) {
        out = out.split(src).join(tgt);
      }
      return out;
    }

    let generatedAudioCount = 0;
    let generatedWordCount = 0;
    let lastEngine = 'Edge-TTS';
    const touchedStoryIds = new Set<string>();

    for (const st of stories) {
      for (const loc of st.locales) {
        const langKey = loc.langCode;
        const rawContent = String(loc.content || '').trim();
        if (!rawContent) continue;

        const voice = voicesMap[langKey] || DEFAULT_VOICES[langKey] || DEFAULT_VOICES.hk;
        const units = tokenizeStoryContent(loc.title, rawContent, langKey);
        const rawAudioUrl = (loc.audioUrl || '').replace(/^\/?reading\/assets\/audio\//, '');
        const rawExactUrl = (loc.exactAudioUrl || '').replace(/^\/?reading\/assets\/audio\//, '');
        const audioFileName = rawAudioUrl || `${langKey}/${st.id}.mp3`;
        const exactFileName = rawExactUrl || `${langKey}/${st.id}_exact.mp3`;
        const normalMp3 = path.join(audioDir, audioFileName);
        const exactMp3 = path.join(audioDir, exactFileName);
        const isZh = ['hk', 'tw', 'cn'].includes(langKey);

        // 1. 生成整篇自然流暢朗讀 MP3（對齊參考腳本 rate = -12%，即 0.88）
        let cleanFullText = (langKey === 'en' ? rawContent.replace(/\|/g, ' ').replace(/ {2,}/g, ' ') : rawContent.replace(/[\| ]+/g, '')).trim();
        const cleanTitle = String(loc.title || '').replace(/\|/g, '').trim();
        if (cleanTitle && cleanFullText) {
          const firstLine = cleanFullText.split(/\r?\n/)[0].replace(/[，。！？,.!?\s]/g, '');
          const normTitle = cleanTitle.replace(/[，。！？,.!?\s]/g, '');
          if (firstLine !== normTitle && !firstLine.startsWith(normTitle)) {
            cleanFullText = `${cleanTitle}
${cleanFullText}`;
          }
        }
        if (isZh) {
          const conv = convertChineseScripts(cleanFullText);
          cleanFullText = langKey === 'cn' ? conv.cn : langKey === 'tw' ? conv.tw : conv.hk;
        }
        const ttsFullText = applyPronunciationRules(cleanFullText, langKey, loc.pronunciationMap);

        if (mode === 'all' || !fs.existsSync(normalMp3) || fs.statSync(normalMp3).size <= 200) {
          lastEngine = await synthesizeMp3(ttsFullText, langKey, normalMp3, 0.88, voice, engine);
          generatedAudioCount++;
        }

        // 2. 逐詞波形裁剪首尾靜音並拼接慢速軌道 (_exact.mp3)
        const pcmChunks: Int16Array[] = [makeSilencePcm(100)];
        let exactCursorMs = 100;

        const alignedTokens: Array<{
          isBreak?: boolean;
          text: string;
          isPunct: boolean;
          start: number;
          end: number;
          exactStart: number;
          exactEnd: number;
          wordHash: string;
          diffs?: Record<string, string>;
        }> = [];

        for (let idxItem = 0; idxItem < units.length; idxItem++) {
          const u = units[idxItem];
          if (u.isBreak) {
            pcmChunks.push(makeSilencePcm(500));
            exactCursorMs += 500;
            alignedTokens.push({
              isBreak: true,
              text: '\n',
              isPunct: false,
              start: 0,
              end: 0,
              exactStart: exactCursorMs,
              exactEnd: exactCursorMs,
              wordHash: '',
            });
            continue;
          }

          if (u.isPunct) {
            const pauseMs = /[。！？!?]/.test(u.text) ? 400 : 220;
            const est = exactCursorMs;
            pcmChunks.push(makeSilencePcm(pauseMs));
            exactCursorMs += pauseMs;
            alignedTokens.push({
              text: u.text,
              isPunct: true,
              start: 0,
              end: 0,
              exactStart: est,
              exactEnd: exactCursorMs,
              wordHash: '',
            });
            continue;
          }

          let speakWord = u.text.trim();
          if (langKey === 'en') {
            if (speakWord === 'a') {
              speakWord = 'uh';
            } else if (speakWord.toLowerCase() === 'the') {
              const nextW = units.slice(idxItem + 1).find((x) => !x.isBreak && !x.isPunct)?.text || '';
              speakWord = /^[aeiou]/i.test(nextW) ? 'thee' : 'thuh';
            }
          } else if (isZh) {
            const conv = convertChineseScripts(speakWord);
            speakWord = langKey === 'cn' ? conv.cn : langKey === 'tw' ? conv.tw : conv.hk;
          }
          speakWord = applyPronunciationRules(speakWord, langKey, loc.pronunciationMap);

          const h = calcVoiceWordHash(voice, speakWord);
          const langWordsDir = path.join(wordsDir, langKey);
          fs.mkdirSync(langWordsDir, { recursive: true });
          const wMp3 = path.join(langWordsDir, `${h}.mp3`);
          if (mode === 'all' || !fs.existsSync(wMp3) || fs.statSync(wMp3).size <= 100) {
            lastEngine = await synthesizeMp3(speakWord, langKey, wMp3, 0.9, voice, engine);
            generatedWordCount++;
            await prisma.readingWordAudio.upsert({
              where: { langCode_word: { langCode: langKey, word: u.text.trim() } },
              update: { audioHash: h },
              create: { langCode: langKey, word: u.text.trim(), audioHash: h },
            }).catch(() => {});
          }

          const { pcm, durMs } = await trimWordMp3ToPcm(wMp3);
          const est = exactCursorMs;
          const eed = exactCursorMs + durMs;
          pcmChunks.push(pcm);
          pcmChunks.push(makeSilencePcm(30));
          exactCursorMs = eed + 30;

          let diffs: Record<string, string> | undefined;
          if (isZh) {
            const scripts = convertChineseScripts(u.text);
            const d: Record<string, string> = {};
            if (scripts.hk !== u.text) d.hk = scripts.hk;
            if (scripts.tw !== u.text) d.tw = scripts.tw;
            if (scripts.cn !== u.text) d.cn = scripts.cn;
            if (Object.keys(d).length > 0) diffs = d;
          }

          alignedTokens.push({
            text: u.text,
            isPunct: false,
            start: est,
            end: eed,
            exactStart: est,
            exactEnd: eed,
            wordHash: h,
            ...(diffs ? { diffs } : {}),
          });
        }

        if (mode === 'all' || !fs.existsSync(exactMp3) || fs.statSync(exactMp3).size <= 200) {
          await encodePcmChunksToMp3(pcmChunks, exactMp3);
          generatedAudioCount++;
        }

        // 3. 對流暢朗讀 MP3 進行 70% RMS 能量包絡 + 30% 音節/停頓權重混合對齊
        await alignNaturalTrackWithRms(normalMp3, alignedTokens, langKey);

        // 4. 寫入 .align.json 供 publishDbToStaticJson 直接採用
        const compactAligned: unknown[] = alignedTokens.map((tk) => {
          if (tk.isBreak) return [0];
          const baseRow: unknown[] = [
            tk.text,
            tk.start,
            tk.end,
            tk.exactStart,
            tk.exactEnd,
            tk.isPunct ? '' : tk.wordHash,
          ];
          if (tk.diffs && Object.keys(tk.diffs).length > 0) {
            baseRow.push(tk.diffs);
          }
          return baseRow;
        });
        fs.writeFileSync(`${normalMp3}.align.json`, JSON.stringify(compactAligned));

        if (!loc.audioUrl || !loc.exactAudioUrl) {
          await prisma.readingStoryLocale.update({
            where: { id: loc.id },
            data: { audioUrl: audioFileName, exactAudioUrl: exactFileName },
          });
        }
        touchedStoryIds.add(st.id);
      }
    }

    if (touchedStoryIds.size > 0) {
      await publishDbToStaticJson({
        forceRebuildAll: false,
        storyIds: Array.from(touchedStoryIds),
      });
    }

    return NextResponse.json({
      ok: true,
      storiesCount: stories.length,
      generatedAudioCount,
      generatedWordCount,
      engine: lastEngine,
    });
  } catch (err: any) {
    console.error('generate-assets error:', err);
    return NextResponse.json({ ok: false, error: err?.message || '音頻生成失敗' }, { status: 500 });
  }
}
