import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { prisma } from '@/lib/prisma';
import { publishDbToStaticJson } from '@/lib/reading-cms';

const execFileAsync = promisify(execFile);

const VOICE_MAP: Record<string, { edge: string; mac: string }> = {
  hk: { edge: 'zh-HK-HiuGaaiNeural', mac: 'Sinji' },
  tw: { edge: 'zh-TW-HsiaoChenNeural', mac: 'Meijia' },
  cn: { edge: 'zh-CN-XiaoxiaoNeural', mac: 'Tingting' },
  en: { edge: 'en-US-JennyNeural', mac: 'Samantha' }
};

async function synthesizeMp3(text: string, langKey: string, outMp3: string, rateScale = 1.0) {
  const cleanText = text.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanText) return;
  const v = VOICE_MAP[langKey] || VOICE_MAP.hk;

  try {
    const ratePct = Math.round((rateScale - 1) * 100);
    const rateStr = ratePct >= 0 ? `+${ratePct}%` : `${ratePct}%`;
    await execFileAsync('edge-tts', ['--voice', v.edge, `--rate=${rateStr}`, '--text', cleanText, '--write-media', outMp3]);
    if (fs.existsSync(outMp3) && fs.statSync(outMp3).size > 200) return;
  } catch {}

  const tmpAiff = `${outMp3}.tmp.aiff`;
  const wpm = String(Math.round((langKey === 'en' ? 165 : 190) * rateScale));
  try {
    await execFileAsync('say', ['-v', v.mac, '-r', wpm, '-o', tmpAiff, cleanText]);
    await execFileAsync('ffmpeg', ['-y', '-i', tmpAiff, '-codec:a', 'libmp3lame', '-qscale:a', '5', outMp3]);
  } finally {
    if (fs.existsSync(tmpAiff)) fs.unlinkSync(tmpAiff);
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const level = body.level ? Number(body.level) : undefined;
    const storyId = body.storyId ? String(body.storyId) : undefined;
    const mode = body.mode === 'all' ? 'all' : 'missing';

    const audioDir = path.join(process.cwd(), 'public/reading/assets/audio');
    const wordsDir = path.join(process.cwd(), 'public/reading/assets/words');
    fs.mkdirSync(audioDir, { recursive: true });
    fs.mkdirSync(wordsDir, { recursive: true });

    await publishDbToStaticJson({ forceRebuildAll: mode === 'all' });

    const stories = await prisma.readingStory.findMany({
      where: {
        ...(level ? { level } : {}),
        ...(storyId ? { id: storyId } : {})
      },
      include: { locales: true }
    });

    let generatedAudioCount = 0;
    let generatedWordCount = 0;

    for (const st of stories) {
      for (const loc of st.locales) {
        const langKey = loc.langCode;
        const cleanFullText = String(loc.content || '').replace(/\|/g, langKey === 'en' ? ' ' : '').trim();
        if (!cleanFullText) continue;

        const audioFileName = loc.audioUrl || `${st.id}_${langKey}.mp3`;
        const exactFileName = loc.exactAudioUrl || `${st.id}_${langKey}_exact.mp3`;
        const normalMp3 = path.join(audioDir, audioFileName);
        const exactMp3 = path.join(audioDir, exactFileName);

        if (mode === 'all' || !fs.existsSync(normalMp3)) {
          await synthesizeMp3(cleanFullText, langKey, normalMp3, 1.0);
          generatedAudioCount++;
        }
        if (mode === 'all' || !fs.existsSync(exactMp3)) {
          await synthesizeMp3(cleanFullText, langKey, exactMp3, 0.78);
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

    const wordRecords = await prisma.readingWordAudio.findMany();
    for (const wr of wordRecords) {
      const wordMp3 = path.join(wordsDir, `${wr.audioHash}.mp3`);
      if (mode === 'all' || !fs.existsSync(wordMp3)) {
        await synthesizeMp3(wr.word, wr.langCode, wordMp3, 0.92);
        generatedWordCount++;
      }
    }

    await publishDbToStaticJson({ forceRebuildAll: true });

    return NextResponse.json({
      ok: true,
      storiesCount: stories.length,
      generatedAudioCount,
      generatedWordCount
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
