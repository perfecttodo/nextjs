import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execSync } from 'child_process';

const ROOT = process.cwd();
const STORIES_DIR = path.join(ROOT, 'public/reading/stories');
const AUDIO_DIR = path.join(ROOT, 'public/reading/assets/audio');
const WORDS_DIR = path.join(ROOT, 'public/reading/assets/words');

fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(WORDS_DIR, { recursive: true });

const args = process.argv.slice(2);
const levelArg = Number(args.find(a => a.startsWith('--level='))?.split('=')[1] || 5);
const modeArg = args.find(a => a.startsWith('--mode='))?.split('=')[1] || 'missing'; // 'missing' | 'all'

const VOICE_MAP = {
  hk: { edge: 'zh-HK-HiuMaanNeural', say: 'Sinji' },
  tw: { edge: 'zh-TW-HsiaoChenNeural', say: 'Meijia' },
  cn: { edge: 'zh-CN-XiaoxiaoNeural', say: 'Tingting' },
  en: { edge: 'en-US-AnaNeural', say: 'Samantha' }
};

function hasCmd(cmd) {
  try { execSync(`command -v ${cmd}`, { stdio: 'ignore' }); return true; } catch { return false; }
}
const HAS_EDGE_CLI = hasCmd('edge-tts');
const HAS_PY_EDGE = (() => {
  try { execSync('python3 -c "import edge_tts"', { stdio: 'ignore' }); return true; } catch { return false; }
})();
const HAS_FFMPEG = hasCmd('ffmpeg');

function wordHash(text, langKey) {
  return crypto.createHash('md5').update(`${langKey}:${text}`).digest('hex').slice(0, 12);
}

function synthesizeMp3(text, langKey, outMp3, rate = '+0%') {
  const clean = String(text || '').trim();
  if (!clean) return false;
  const v = VOICE_MAP[langKey] || VOICE_MAP.hk;
  const escaped = clean.replace(/"/g, '\\"');

  if (HAS_EDGE_CLI) {
    execSync(`edge-tts --voice "${v.edge}" --rate="${rate}" --text "${escaped}" --write-media "${outMp3}"`, { stdio: 'ignore' });
    return fs.existsSync(outMp3);
  }
  if (HAS_PY_EDGE) {
    execSync(`python3 -m edge_tts --voice "${v.edge}" --rate="${rate}" --text "${escaped}" --write-media "${outMp3}"`, { stdio: 'ignore' });
    return fs.existsSync(outMp3);
  }
  if (process.platform === 'darwin') {
    const tmpAiff = `${outMp3}.aiff`;
    const wpm = rate.startsWith('-') ? 135 : 185;
    execSync(`say -v "${v.say}" -r ${wpm} -o "${tmpAiff}" "${escaped}"`, { stdio: 'ignore' });
    if (HAS_FFMPEG) {
      execSync(`ffmpeg -y -i "${tmpAiff}" -codec:a libmp3lame -qscale:a 4 "${outMp3}"`, { stdio: 'ignore' });
    } else {
      execSync(`afconvert -f mp4f -d aac "${tmpAiff}" "${outMp3}"`, { stdio: 'ignore' });
    }
    if (fs.existsSync(tmpAiff)) fs.unlinkSync(tmpAiff);
    return fs.existsSync(outMp3);
  }
  return false;
}

function getDurationMs(filePath, fallbackChars = 4) {
  try {
    if (HAS_FFMPEG) {
      const out = execSync(`ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${filePath}"`).toString().trim();
      const sec = parseFloat(out);
      if (sec > 0) return Math.round(sec * 1000);
    }
    if (process.platform === 'darwin') {
      const out = execSync(`afinfo "${filePath}" | grep "estimated duration"`).toString();
      const m = out.match(/([\d.]+)\s*sec/);
      if (m) return Math.round(parseFloat(m[1]) * 1000);
    }
  } catch {}
  return Math.max(600, fallbackChars * 320);
}

const levelFile = path.join(STORIES_DIR, `level_${levelArg}.json`);
if (!fs.existsSync(levelFile)) {
  console.error(JSON.stringify({ ok: false, error: `找不到 level_${levelArg}.json` }));
  process.exit(1);
}

const list = JSON.parse(fs.readFileSync(levelFile, 'utf8'));
let generatedAudio = 0;
let generatedWords = 0;
let skipped = 0;

for (const st of list) {
  for (const langKey of ['hk', 'tw', 'cn', 'en']) {
    const trackFile = path.join(STORIES_DIR, `${st.id}_${langKey}.json`);
    if (!fs.existsSync(trackFile)) continue;
    const track = JSON.parse(fs.readFileSync(trackFile, 'utf8'));
    const tokens = Array.isArray(track.tokens) ? track.tokens : [];

    // 1. 生成每個獨立字詞的 MP3 音頻
    const sentenceParts = [];
    for (const tk of tokens) {
      if (!Array.isArray(tk) || tk.length === 1) {
        sentenceParts.push('\n');
        continue;
      }
      const word = String(tk[0] || '').trim();
      sentenceParts.push(word);
      const isPunct = /^[，。！？、；：「」『』（）,.!?;:'"()-]+$/.test(word);
      if (!word || isPunct) continue;

      const h = tk[5] || wordHash(word, langKey);
      tk[5] = h;
      const wMp3 = path.join(WORDS_DIR, `${h}.mp3`);
      if (modeArg === 'all' || !fs.existsSync(wMp3)) {
        if (synthesizeMp3(word, langKey, wMp3, '-10%')) generatedWords++;
      } else {
        skipped++;
      }
    }

    const fullText = langKey === 'en'
      ? sentenceParts.join(' ').replace(/\s+([,.!?;:])/g, '$1')
      : sentenceParts.join('');

    // 2. 生成整篇自然語速 MP3 與逐字慢讀 MP3
    const mainMp3Name = `${st.id}_${langKey}.mp3`;
    const exactMp3Name = `${st.id}_${langKey}_exact.mp3`;
    const mainMp3Path = path.join(AUDIO_DIR, mainMp3Name);
    const exactMp3Path = path.join(AUDIO_DIR, exactMp3Name);

    if (modeArg === 'all' || !fs.existsSync(mainMp3Path)) {
      if (synthesizeMp3(fullText, langKey, mainMp3Path, '+0%')) generatedAudio++;
    } else {
      skipped++;
    }
    if (modeArg === 'all' || !fs.existsSync(exactMp3Path)) {
      if (synthesizeMp3(fullText, langKey, exactMp3Path, '-22%')) generatedAudio++;
    } else {
      skipped++;
    }

    // 3. 根據實際音頻總時長自動校準每個 token 的起止時間軸
    const mainDur = getDurationMs(mainMp3Path, fullText.length);
    const exactDur = getDurationMs(exactMp3Path, fullText.length);
    const totalWeight = tokens.reduce((acc, tk) => {
      if (!Array.isArray(tk) || tk.length === 1) return acc + 2;
      return acc + Math.max(1, String(tk[0]).length);
    }, 0) || 1;

    let curMain = 120;
    let curExact = 120;
    const usableMain = Math.max(500, mainDur - 240);
    const usableExact = Math.max(500, exactDur - 240);

    for (const tk of tokens) {
      if (!Array.isArray(tk) || tk.length === 1) {
        curMain += Math.round((2 / totalWeight) * usableMain);
        curExact += Math.round((2 / totalWeight) * usableExact);
        continue;
      }
      const w = Math.max(1, String(tk[0]).length);
      const stepM = Math.round((w / totalWeight) * usableMain);
      const stepE = Math.round((w / totalWeight) * usableExact);
      tk[1] = curMain;
      tk[2] = curMain + stepM;
      tk[3] = curExact;
      tk[4] = curExact + stepE;
      curMain += stepM;
      curExact += stepE;
    }

    track.audioUrl = mainMp3Name;
    track.exactAudioUrl = exactMp3Name;
    fs.writeFileSync(trackFile, JSON.stringify(track));
  }
}

console.log(JSON.stringify({ ok: true, level: levelArg, mode: modeArg, storiesCount: list.length, generatedAudio, generatedWords, skipped }));
