"use client";
import React, { useState } from "react";

interface Props {
  content: string;
  lang: string;
  onChange: (next: string) => void;
  onTip: (msg: string) => void;
}

export default function WordSegmenter({ content, lang, onChange, onTip }: Props) {
  const [open, setOpen] = useState(true);
  const punctRe = /^[，。！？；：「」『』（）《》、,.!?;:'"()\[\]\-—…]+$/;

  const initSeg = () => {
    const raw = String(content || "").replace(/\|/g, "");
    const segText = raw.split(/\r?\n/).map(line => {
      if (!line.trim()) return "";
      if (lang === "en") return (line.trim().match(/[A-Za-z0-9'-]+|[.,!?;:'"()\[\]\-—…]/g) || []).join("|");
      const sep = (!line.includes("|") && /\s/.test(line.trim())) ? " " : "|";
      return Array.from(line.trim()).filter(c => !/\s/.test(c)).join(sep);
    }).filter(Boolean).join("\n");
    onChange(segText);
    onTip("✂️ 已切換為逐字/逐詞邊界模式，請點擊 🔗 合併詞組");
  };

  const speak = (tok: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(tok);
    const fallbackBcp47: Record<string, string> = { hk: "zh-HK", tw: "zh-TW", cn: "zh-CN", en: "en-US", ja: "ja-JP", ko: "ko-KR", fr: "fr-FR", es: "es-ES" };
    u.lang = fallbackBcp47[lang] || lang;
    u.rate = 0.85;
    window.speechSynthesis.speak(u);
  };

  const lines = String(content || "").split(/\r?\n/).filter(Boolean);

  return (
    <div style={{ marginTop: 10, background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 10, padding: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, flexWrap: "wrap", gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: "#92400E" }}>✂️ 視覺化分詞調整器（支持空格或 | 分隔 · 點 🔗 合併相鄰詞 · 點多字詞拆開 · 點 🔊 試聽發音）</span>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" onClick={initSeg} style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid #F59E0B", background: "#FFF", color: "#B45309", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>初始化分詞</button>
          <button type="button" onClick={() => { onChange(String(content || "").replace(/\|/g, "")); onTip("🧹 已清除分詞標記"); }} style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid #CBD5E1", background: "#FFF", color: "#64748B", fontSize: 11, cursor: "pointer" }}>清除標記</button>
          <button type="button" onClick={() => setOpen(!open)} style={{ padding: "3px 8px", borderRadius: 6, border: "none", background: "#FEF3C7", color: "#92400E", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{open ? "收起 ▲" : "展開 ▼"}</button>
        </div>
      </div>
      {open && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto", background: "#FFF", padding: 8, borderRadius: 8, border: "1px solid #FDE68A" }}>
          {lines.map((line, lIdx) => {
            const hasCustomSep = line.includes("|") || (lang !== "en" && /\s/.test(line.trim()));
            const tokens = hasCustomSep
              ? line.split(/[\|\s]+/).map(s => s.trim()).filter(Boolean)
              : (lang === "en" ? (line.match(/[A-Za-z0-9'-]+|[.,!?;:'"()\[\]\-—…]/g) || []) : Array.from(line).filter(c => !/\s/.test(c)));
            const updateLine = (nextTokens: string[]) => {
              const nextLines = [...lines];
              const sep = (!line.includes("|") && /\s/.test(line.trim())) ? " " : "|";
          nextLines[lIdx] = nextTokens.join(sep);
              onChange(nextLines.join("\n"));
            };
            return (
              <div key={lIdx} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4, paddingBottom: 4, borderBottom: "1px dashed #F1F5F9" }}>
                {tokens.map((tok, tIdx) => {
                  const isPunct = punctRe.test(tok);
                  const canSplit = !isPunct && tok.length > 1 && lang !== "en";
                  return (
                    <span key={tIdx} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                      <span
                        onClick={() => canSplit && updateLine([...tokens.slice(0, tIdx), ...Array.from(tok), ...tokens.slice(tIdx + 1)])}
                        title={canSplit ? "點擊拆分成單字" : ""}
                        style={{ padding: "3px 7px", borderRadius: 6, background: isPunct ? "#F1F5F9" : (tok.length > 1 ? "#DBEAFE" : "#F8FAFC"), border: isPunct ? "1px solid #E2E8F0" : (tok.length > 1 ? "1px solid #93C5FD" : "1px solid #CBD5E1"), color: isPunct ? "#64748B" : "#1E293B", fontSize: 13, fontWeight: tok.length > 1 ? 800 : 500, cursor: canSplit ? "pointer" : "default" }}
                      >
                        {tok}
                        {!isPunct && <button type="button" onClick={(e) => { e.stopPropagation(); speak(tok); }} style={{ marginLeft: 4, border: "none", background: "none", padding: 0, cursor: "pointer", fontSize: 11 }} title="試聽">🔊</button>}
                      </span>
                      {tIdx < tokens.length - 1 && !isPunct && !punctRe.test(tokens[tIdx + 1]) && (
                        <button type="button" onClick={() => updateLine([...tokens.slice(0, tIdx), lang === "en" ? `${tok} ${tokens[tIdx + 1]}` : `${tok}${tokens[tIdx + 1]}`, ...tokens.slice(tIdx + 2)])} title="合併相鄰詞" style={{ border: "none", background: "#FEF3C7", color: "#D97706", borderRadius: 4, padding: "1px 4px", fontSize: 10, cursor: "pointer", fontWeight: 900 }}>🔗</button>
                      )}
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
