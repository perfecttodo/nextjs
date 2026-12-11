import fs from "fs";
import path from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import * as OpenCC from "opencc-js";

const execFileAsync = promisify(execFile);

const convHK = OpenCC.Converter({ from: "t", to: "hk" });
const convTW = OpenCC.Converter({ from: "t", to: "tw" });
const convCN = OpenCC.Converter({ from: "t", to: "cn" });

export function convertChineseScripts(text: string): { hk: string; tw: string; cn: string } {
  return {
    hk: convHK(text),
    tw: convTW(text),
    cn: convCN(text).replace(/牠/g, "它"),
  };
}

async function decodeMp3ToPcm(mp3Path: string, sampleRate: number): Promise<Int16Array> {
  if (!fs.existsSync(mp3Path) || fs.statSync(mp3Path).size < 100) {
    return new Int16Array(0);
  }
  try {
    const { stdout } = await execFileAsync(
      "ffmpeg",
      ["-y", "-i", mp3Path, "-f", "s16le", "-ac", "1", "-acodec", "pcm_s16le", "-ar", String(sampleRate), "-"],
      { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 }
    );
    if (!stdout || stdout.length < 2) return new Int16Array(0);
    return new Int16Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.byteLength / 2));
  } catch {
    return new Int16Array(0);
  }
}

export async function trimWordMp3ToPcm(mp3Path: string, sampleRate = 24000): Promise<{ pcm: Int16Array; durMs: number }> {
  const samples = await decodeMp3ToPcm(mp3Path, sampleRate);
  if (samples.length === 0) {
    return { pcm: new Int16Array(Math.round(sampleRate * 0.2)), durMs: 200 };
  }

  const hop = Math.floor(sampleRate * 0.005);
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]);
    if (v > maxAbs) maxAbs = v;
  }
  const thresh = maxAbs * 0.04;

  let trimSt = 0;
  for (let i = 0; i < samples.length - hop; i += hop) {
    let winMax = 0;
    for (let j = i; j < i + hop; j++) {
      const v = Math.abs(samples[j]);
      if (v > winMax) winMax = v;
    }
    if (winMax > thresh) {
      trimSt = Math.max(0, i - Math.floor(sampleRate * 0.015));
      break;
    }
  }

  let trimEd = samples.length;
  for (let i = samples.length - hop; i > 0; i -= hop) {
    let winMax = 0;
    for (let j = i; j < i + hop; j++) {
      const v = Math.abs(samples[j]);
      if (v > winMax) winMax = v;
    }
    if (winMax > thresh) {
      trimEd = Math.min(samples.length, i + hop + Math.floor(sampleRate * 0.02));
      break;
    }
  }

  const trimmed = trimEd > trimSt ? samples.subarray(trimSt, trimEd) : samples;
  const durMs = Math.round((trimmed.length / sampleRate) * 1000);
  return { pcm: trimmed, durMs };
}

export function makeSilencePcm(durMs: number, sampleRate = 24000): Int16Array {
  return new Int16Array(Math.max(1, Math.round((durMs / 1000) * sampleRate)));
}

export async function encodePcmChunksToMp3(chunks: Int16Array[], outMp3: string, sampleRate = 24000): Promise<void> {
  fs.mkdirSync(path.dirname(outMp3), { recursive: true });
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  const merged = new Int16Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const tmpPcm = path.join(os.tmpdir(), `exact_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.pcm`);
  try {
    fs.writeFileSync(tmpPcm, Buffer.from(merged.buffer, merged.byteOffset, merged.byteLength));
    await execFileAsync("ffmpeg", [
      "-y",
      "-f", "s16le",
      "-ar", String(sampleRate),
      "-ac", "1",
      "-i", tmpPcm,
      "-codec:a", "libmp3lame",
      "-b:a", "128k",
      outMp3,
    ]);
  } finally {
    if (fs.existsSync(tmpPcm)) fs.unlinkSync(tmpPcm);
  }
}

export interface AlignableToken {
  isBreak?: boolean;
  text?: string;
  isPunct?: boolean;
  start?: number;
  end?: number;
}

export async function alignNaturalTrackWithRms(
  mp3Path: string,
  tokens: AlignableToken[],
  langKey: string
): Promise<boolean> {
  const sr = 16000;
  const wav = await decodeMp3ToPcm(mp3Path, sr);
  const hop = 160;
  const nFrames = Math.floor(wav.length / hop);
  if (nFrames < 10) return false;

  const rms = new Float64Array(nFrames);
  for (let f = 0; f < nFrames; f++) {
    let sumSq = 0;
    const base = f * hop;
    for (let k = 0; k < hop; k++) {
      const norm = wav[base + k] / 32768.0;
      sumSq += norm * norm;
    }
    rms[f] = Math.sqrt(sumSq / hop);
  }

  const rmsSmooth = new Float64Array(nFrames);
  let maxRms = 0;
  for (let f = 0; f < nFrames; f++) {
    let acc = 0;
    let cnt = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = f + d;
      if (idx >= 0 && idx < nFrames) {
        acc += rms[idx];
        cnt++;
      }
    }
    rmsSmooth[f] = acc / cnt;
    if (rmsSmooth[f] > maxRms) maxRms = rmsSmooth[f];
  }
  if (maxRms <= 1e-5) return false;

  const thresh = maxRms * 0.08;
  let firstActive = -1;
  let lastActive = -1;
  for (let f = 0; f < nFrames; f++) {
    if (rmsSmooth[f] > thresh) {
      if (firstActive === -1) firstActive = f;
      lastActive = f;
    }
  }
  if (firstActive === -1) return false;

  const speechSt = Math.max(0, firstActive - 2);
  const speechEd = Math.min(nFrames - 1, lastActive + 3);
  const spanFrames = Math.max(1, speechEd - speechSt);

  const subLen = speechEd - speechSt + 1;
  const energyCdf = new Float64Array(subLen + 1);
  let energyTotal = 0;
  for (let i = 0; i < subLen; i++) {
    const e = Math.max(rmsSmooth[speechSt + i], thresh * 0.25);
    energyTotal += e;
    energyCdf[i + 1] = energyTotal;
  }
  if (energyTotal > 0) {
    for (let i = 0; i <= subLen; i++) energyCdf[i] /= energyTotal;
  }

  const validIndices: number[] = [];
  const weights: number[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const tk = tokens[idx];
    if (tk.isBreak) {
      validIndices.push(idx);
      weights.push(3.5);
      continue;
    }
    const txt = String(tk.text || "").trim();
    if (!txt) continue;
    validIndices.push(idx);
    if (tk.isPunct) {
      if (/[。！？.!?]/.test(txt)) weights.push(2.6);
      else if (/[，、；：,;:]/.test(txt)) weights.push(1.5);
      else weights.push(0.5);
    } else if (langKey === "en" || /^[A-Za-z0-9]/.test(txt)) {
      const syllables = (txt.toLowerCase().match(/[aeiouy]+/g) || []).length;
      weights.push(Math.max(1.2, syllables * 1.1 + txt.length * 0.15));
    } else {
      weights.push(Math.max(1.0, txt.length * 1.15));
    }
  }

  if (validIndices.length === 0) return false;
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  const cumW = new Float64Array(weights.length + 1);
  for (let i = 0; i < weights.length; i++) {
    cumW[i + 1] = cumW[i] + weights[i] / totalW;
  }

  const interpEnergy = (w: number): number => {
    if (w <= 0) return 0;
    if (w >= 1) return 1;
    let lo = 0;
    let hi = subLen;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (energyCdf[mid] < w) lo = mid + 1;
      else hi = mid;
    }
    const idx = Math.max(1, lo);
    const c0 = energyCdf[idx - 1];
    const c1 = energyCdf[idx];
    const frac = c1 > c0 ? (w - c0) / (c1 - c0) : 0;
    return ((idx - 1) + frac) / subLen;
  };

  for (let i = 0; i < validIndices.length; i++) {
    const tk = tokens[validIndices[i]];
    const w0 = cumW[i];
    const w1 = cumW[i + 1];
    const f0 = speechSt + spanFrames * (0.7 * interpEnergy(w0) + 0.3 * w0);
    const f1 = speechSt + spanFrames * (0.7 * interpEnergy(w1) + 0.3 * w1);
    const stMs = Math.round(f0 * 10);
    if (tk.isBreak) {
      tk.start = stMs;
      tk.end = stMs;
    } else if (tk.isPunct) {
      tk.start = stMs;
      tk.end = Math.min(Math.round(f1 * 10), stMs + 80);
    } else {
      tk.start = stMs;
      tk.end = Math.max(stMs + 80, Math.round(f1 * 10));
    }
  }
  return true;
}
