"use client";
import React, { useState, useRef } from "react";

export const VOICE_OPTIONS: Record<string, Array<{ id: string; label: string }>> = {
  hk: [
    { id: "zh-HK-HiuGaaiNeural", label: "👩 曉佳 (粵語·溫柔女聲)" },
    { id: "zh-HK-HiuMaanNeural", label: "👩 曉曼 (粵語·清晰女聲)" },
    { id: "zh-HK-WanLungNeural", label: "👨 雲龍 (粵語·親切男聲)" },
  ],
  tw: [
    { id: "zh-TW-HsiaoChenNeural", label: "👩 曉臻 (國語·溫暖女聲)" },
    { id: "zh-TW-HsiaoYuNeural", label: "👧 曉雨 (國語·活潑女聲)" },
    { id: "zh-TW-YunJheNeural", label: "👨 雲哲 (國語·陽光男聲)" },
  ],
  cn: [
    { id: "zh-CN-XiaoxiaoNeural", label: "👩 曉曉 (普通話·故事女聲)" },
    { id: "zh-CN-XiaoyiNeural", label: "👧 曉伊 (普通話·可愛童聲)" },
    { id: "zh-CN-YunxiNeural", label: "👦 雲希 (普通話·少年男聲)" },
  ],
  en: [
    { id: "en-US-AnaNeural", label: "👧 Ana (English·可愛童聲)" },
    { id: "en-US-JennyNeural", label: "👩 Jenny (English·自然女聲)" },
    { id: "en-US-GuyNeural", label: "👨 Guy (English·溫和男聲)" },
  ],
  ja: [
    { id: "ja-JP-NanamiNeural", label: "👩 七海 Nanami (日本語·溫柔女聲 / Mac Kyoko)" },
    { id: "ja-JP-AoiNeural", label: "👧 葵 Aoi (日本語·可愛童聲 / Mac Kyoko)" },
    { id: "ja-JP-KeitaNeural", label: "👨 圭太 Keita (日本語·親切男聲 / Mac Otoya)" },
  ],
};

interface Props {
  lang: string;
  engine: string;
  voices: Record<string, string>;
  sampleText: string;
  voiceDirty?: boolean;
  genBusy?: boolean;
  onChangeEngine: (eng: string) => void;
  onChangeVoice: (lang: string, voiceId: string) => void;
  onRebuildStory?: () => void;
  onTip: (msg: string) => void;
}

export default function VoicePickerBar({
  lang,
  engine,
  voices,
  sampleText,
  voiceDirty,
  genBusy,
  onChangeEngine,
  onChangeVoice,
  onRebuildStory,
  onTip,
}: Props) {
  const [testing, setTesting] = useState(false);
  const [actualEngine, setActualEngine] = useState<string>("");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const opts = VOICE_OPTIONS[lang] || VOICE_OPTIONS.hk;
  const curVoice = voices[lang] || opts[0]?.id || "";

  const handlePreview = async () => {
    const firstLine =
      String(sampleText || "")
        .replace(/\|/g, lang === "en" ? " " : "")
        .split(/\r?\n/)
        .find((l) => l.trim()) ||
      (lang === "en" ? "Hello, let us read a story together!" : "你好，我們一起來讀故事吧！");
    setTesting(true);
    try {
      const r = await fetch("/api/reading/generate-assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ previewText: firstLine, lang, voice: curVoice, engine }),
      }).then((x) => x.json());
      if (!r.ok || !r.audioBase64) throw new Error(r.error || "試聽失敗");
      if (r.engine) setActualEngine(r.engine);
      if (audioRef.current) audioRef.current.pause();
      const au = new Audio(r.audioBase64);
      audioRef.current = au;
      await au.play();
      onTip(`🔊 正在試聽（引擎：${r.engine || engine}）`);
    } catch (e: any) {
      onTip("❌ " + (e?.message || "試聽失敗"));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", background: "#F0F9FF", border: "1px solid #BAE6FD", borderRadius: 8, padding: "7px 10px", marginBottom: 10 }}>
      <span style={{ fontSize: 12, fontWeight: 800, color: "#0369A1" }}>⚙️ 引擎：</span>
      <select value={engine} onChange={(e) => onChangeEngine(e.target.value)} style={{ padding: "5px 8px", borderRadius: 7, border: "1px solid #7DD3FC", background: "#FFF", fontSize: 12, fontWeight: 700, color: "#0C4A6E" }}>
        <option value="auto">🤖 自動優先 Edge-TTS</option>
        <option value="edge">🌐 Next.js Edge-TTS</option>
        <option value="mac">💻 macOS Say 離線</option>
      </select>
      <span style={{ fontSize: 12, fontWeight: 800, color: "#0369A1" }}>🎙️ 音色：</span>
      <select value={curVoice} onChange={(e) => onChangeVoice(lang, e.target.value)} style={{ flex: 1, minWidth: 170, padding: "5px 8px", borderRadius: 7, border: "1px solid #7DD3FC", background: "#FFF", fontSize: 12, fontWeight: 700, color: "#0C4A6E" }}>
        {opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      <button type="button" disabled={testing} onClick={handlePreview} style={{ padding: "5px 12px", borderRadius: 7, border: "none", background: "#0284C7", color: "#FFF", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
        {testing ? "⏳ 合成中..." : "🎧 試聽音色"}
      </button>
      {actualEngine && (
        <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 99, background: actualEngine.startsWith("Next.js") ? "#DCFCE7" : "#FEF3C7", color: actualEngine.startsWith("Next.js") ? "#15803D" : "#B45309", fontWeight: 800 }}>
          ✅ {actualEngine}
        </span>
      )}
      {voiceDirty && (
        <div style={{ width: "100%", marginTop: 4, padding: "6px 10px", borderRadius: 7, background: "#FEF3C7", border: "1px solid #F59E0B", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: "#92400E" }}>⚠️ 音色設定已變更！現有 MP3 仍為舊音色，請重新生成以套用新聲音。</span>
          {onRebuildStory && (
            <button type="button" disabled={genBusy} onClick={onRebuildStory} style={{ padding: "4px 10px", borderRadius: 6, border: "none", background: "#D97706", color: "#FFF", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
              {genBusy ? "⏳ 生成中..." : "🔄 立即用新音色重建本篇"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
