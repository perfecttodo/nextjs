"use client";
import React, { useState } from "react";
import { LevelItem } from "./LevelManagerModal";

interface Props {
  list: any[];
  allStories: any[];
  dbLevels: LevelItem[];
  langs: any[];
  selId: string;
  isFiltering: boolean;
  onPick: (st: any) => void;
  onCreateInLevel: (lvNum: number) => void;
}

const FALLBACK_LV: Record<number, { bg: string; c: string; t: string }> = {
  1: { bg: "#DCFCE7", c: "#15803D", t: "🌱 Lv.1 啟蒙故事" },
  2: { bg: "#DBEAFE", c: "#1D4ED8", t: "🌿 Lv.2 成長探索" },
  3: { bg: "#F3E8FF", c: "#7E22CE", t: "🌳 Lv.3 智慧寓言" },
  4: { bg: "#FFE4E6", c: "#BE123C", t: "🚀 Lv.4 進階閱讀" },
  5: { bg: "#FEF3C7", c: "#B45309", t: "🤝 Lv.5 禮儀常識" },
};

export default function StoryLevelSidebar({ list, dbLevels, langs, selId, isFiltering, onPick, onCreateInLevel }: Props) {
  const [activeLv, setActiveLv] = useState<number | null>(null);
  const [expandAll, setExpandAll] = useState(false);

  const levelNums = Array.from(new Set(list.map((s) => Number(s.level) || 1))).sort((a, b) => a - b);
  const curOpenLv = activeLv !== null && levelNums.includes(activeLv) ? activeLv : (levelNums[levelNums.length - 1] ?? 1);

  return (
    <>
      {levelNums.length > 1 && (
        <div style={{ display: "flex", gap: 5, overflowX: "auto", paddingBottom: 4 }}>
          {levelNums.map((lvNum) => {
            const cnt = list.filter((s) => (Number(s.level) || 1) === lvNum).length;
            const hasMissing = list.some((s) => (Number(s.level) || 1) === lvNum && !s.allAudioReady);
            const dbLv = dbLevels.find((x) => x.level === lvNum);
            const isCur = !expandAll && curOpenLv === lvNum;
            return (
              <button
                key={lvNum}
                type="button"
                onClick={() => { setExpandAll(false); setActiveLv(lvNum); }}
                style={{ flexShrink: 0, padding: "4px 9px", borderRadius: 99, border: isCur ? "1.5px solid #D97706" : "1px solid #E2E8F0", background: isCur ? "#FEF3C7" : "#F8FAFC", color: isCur ? "#92400E" : "#475569", fontSize: 11, fontWeight: isCur ? 800 : 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                <span>{dbLv?.icon || "📚"} Lv.{lvNum}</span>
                <span style={{ opacity: 0.75 }}>({cnt})</span>
                {hasMissing && <span title="本級有缺失音頻" style={{ width: 6, height: 6, borderRadius: 99, background: "#EF4444" }} />}
              </button>
            );
          })}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#64748B", padding: "0 2px" }}>
        <span>共 {levelNums.length} 級 · {list.length} 篇</span>
        <button type="button" onClick={() => setExpandAll((v) => !v)} style={{ border: "none", background: "none", color: "#0284C7", fontWeight: 700, cursor: "pointer", padding: 0 }}>
          {expandAll ? "單級專注模式" : "展開全部等級"}
        </button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minHeight: 0, overflowY: "auto", paddingRight: 2 }}>
        {levelNums.map((lvNum) => {
          const groupStories = list.filter((s) => (Number(s.level) || 1) === lvNum);
          const dbLv = dbLevels.find((x) => x.level === lvNum);
          const meta = dbLv
            ? { bg: dbLv.badgeBg, c: dbLv.badgeColor, t: `${dbLv.icon} ${dbLv.titles?.hk || `Lv.${lvNum}`}` }
            : (FALLBACK_LV[lvNum] || { bg: "#F1F5F9", c: "#334155", t: `📚 Lv.${lvNum}` });
          const isOpen = isFiltering || expandAll || curOpenLv === lvNum;

          return (
            <div key={lvNum} style={{ border: isOpen ? "1.5px solid #FDE68A" : "1px solid #E2E8F0", borderRadius: 10, background: "#F8FAFC", flexShrink: 0 }}>
              <div onClick={() => { setExpandAll(false); setActiveLv(isOpen ? -1 : lvNum); }} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "9px 10px", borderRadius: isOpen ? "8.5px 8.5px 0 0" : "9px", background: meta.bg, color: meta.c, cursor: "pointer", userSelect: "none", fontWeight: 800, fontSize: 12.5, lineHeight: 1.5 }}>
                <span style={{ flex: 1, wordBreak: "break-word" }}>{meta.t}</span>
                <span style={{ flexShrink: 0, fontSize: 11, background: "rgba(255,255,255,0.78)", padding: "1px 7px", borderRadius: 99, marginTop: 1 }}>{groupStories.length} 篇 {isOpen ? "▲" : "▼"}</span>
              </div>
              {isOpen && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: 8 }}>
                  <button type="button" onClick={() => { setActiveLv(lvNum); onCreateInLevel(lvNum); }} style={{ width: "100%", padding: "5px 8px", borderRadius: 7, border: "1px dashed #CBD5E1", background: "#FFF", color: meta.c, fontSize: 11.5, fontWeight: 800, cursor: "pointer" }}>+ 在本級新建故事</button>
                  {groupStories.map((st) => {
                    const title = st.locales?.find((l: any) => l.langCode === "hk")?.title || st.locales?.[0]?.title || st.id;
                    return (
                      <div key={st.id} onClick={() => { setActiveLv(lvNum); onPick(st); }} style={{ display: "flex", gap: 9, padding: 8, borderRadius: 9, border: selId === st.id ? "2px solid #F59E0B" : "1px solid #E2E8F0", background: selId === st.id ? "#FFFBEB" : "#FFF", cursor: "pointer" }}>
                        <img src={`/reading/assets/covers/${st.cover}`} alt="" loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.display = "none"; }} style={{ width: 42, height: 42, borderRadius: 8, objectFit: "cover", background: "#F1F5F9" }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 2 }}>
                            <span style={{ color: "#64748B", fontWeight: 700 }}>{st.id}</span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <span style={{ fontSize: 10, padding: "0 5px", borderRadius: 4, background: st.allAudioReady ? "#ECFDF5" : "#FEF2F2", color: st.allAudioReady ? "#059669" : "#DC2626", fontWeight: 800 }}>{st.allAudioReady ? "🔊" : "⚠️ 缺音頻"}</span>
                              <span style={{ color: st.status === "PUBLISHED" ? "#16A34A" : "#94A3B8", fontWeight: 700 }}>{st.status === "PUBLISHED" ? "● 上架" : "○ 草稿"}</span>
                            </span>
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginBottom: 4 }}>{title}</div>
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            {langs.map((lg) => {
                              const loc = st.locales?.find((x: any) => x.langCode === lg.code);
                              const pub = loc?.status === "PUBLISHED";
                              return <span key={lg.code} style={{ fontSize: 10, padding: "1px 5px", borderRadius: 4, fontWeight: 700, background: pub ? "#DCFCE7" : loc ? "#FEF3C7" : "#F1F5F9", color: pub ? "#15803D" : loc ? "#B45309" : "#94A3B8" }}>{lg.code.toUpperCase()}</span>;
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
