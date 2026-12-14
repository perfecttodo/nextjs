"use client";
import WordSegmenter from "@/components/WordSegmenter";
import VoicePickerBar from "@/components/VoicePickerBar";
import StoryLevelSidebar from "@/components/StoryLevelSidebar";
import LevelManagerModal, { LevelItem } from "@/components/LevelManagerModal";
import PronunciationModal from "@/components/PronunciationModal";
import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";

const LV: Record<number, { t: string; bg: string; c: string }> = {
  1: { t: "Lv.1 啟蒙", bg: "#DCFCE7", c: "#15803D" },
  2: { t: "Lv.2 進階", bg: "#DBEAFE", c: "#1D4ED8" },
  3: { t: "Lv.3 挑戰", bg: "#FEF3C7", c: "#B45309" },
  4: { t: "Lv.4 自主", bg: "#F3E8FF", c: "#7E22CE" }, 5: { bg: "#FEF3C7", c: "#B45309", t: "Lv.5 禮儀" },
};

export default function ReadingAdminPage() {
  const router = useRouter();
  const [langs, setLangs] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>([]);
  const [selId, setSelId] = useState("");
  const [actLang, setActLang] = useState("hk");
  const [fLv, setFLv] = useState("");
  const [fSt, setFSt] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [genBusy, setGenBusy] = useState(false);
  const [ttsEngine, setTtsEngine] = useState<string>("auto");
  const [voiceDirty, setVoiceDirty] = useState(false);
  const [audioRev, setAudioRev] = useState(0);
  const [voiceMap, setVoiceMap] = useState<Record<string, string>>({
    hk: "zh-HK-HiuGaaiNeural",
    tw: "zh-TW-HsiaoChenNeural",
    cn: "zh-CN-XiaoxiaoNeural",
    en: "en-US-AnaNeural",
    ja: "ja-JP-NanamiNeural",
  });
  const [dbLevels, setDbLevels] = useState<LevelItem[]>([]);
  const [showLvModal, setShowLvModal] = useState(false);
  const [showPronModal, setShowPronModal] = useState(false);
  const [collapsedLvs, setCollapsedLvs] = useState<Record<number, boolean>>({ 2: true, 3: true, 4: true });
  const detailCache = useRef<Record<string, any>>({});
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [fAudio, setFAudio] = useState("");
  const [coverRev, setCoverRev] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState("");
  const [showLang, setShowLang] = useState(false);
  const [nl, setNl] = useState({ code: "", label: "", bcp47: "" });
  const [form, setForm] = useState({ id: "", level: 1, cover: "", status: "PUBLISHED", sortOrder: 0 });
  const [lMap, setLMap] = useState<Record<string, any>>({});

  const tip = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(""), 3200); }, []);

  const loadAll = useCallback(async () => {
    const [lr, sr, lvr] = await Promise.all([
      fetch("/api/reading/cms/languages").then((r) => r.json()),
      fetch("/api/reading/cms/stories").then((r) => r.json()),
      fetch("/api/reading/cms/levels").then((r) => r.json()).catch(() => ({ ok: false })),
    ]);
    if (lr.ok) setLangs(lr.languages || []);
    if (sr.ok) setStories(sr.stories || []);
    if (lvr.ok) setDbLevels(lvr.levels || []);
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
  const pick = async (st: any) => {
    if (dirty && selId && selId !== st.id && !confirm("當前故事修改尚未儲存，確定放棄並切換嗎？")) return;
    setSelId(st.id);
    setForm({ id: st.id, level: st.level, cover: st.cover, status: st.status, sortOrder: st.sortOrder || 0 });
    setDirty(false);
    const applyLocales = (locs: any[]) => {
      const m: Record<string, any> = {};
      (locs || []).forEach((l: any) => { m[l.langCode] = { ...l }; });
      setLMap(m);
    };
    if (detailCache.current[st.id]) {
      applyLocales(detailCache.current[st.id]);
      return;
    }
    applyLocales(st.locales || []);
    setLoadingDetail(true);
    try {
      const r = await fetch(`/api/reading/cms/stories/${st.id}`).then((x) => x.json());
      if (r.ok && r.story) {
        detailCache.current[st.id] = r.story.locales || [];
        applyLocales(r.story.locales || []);
      }
    } finally {
      setLoadingDetail(false);
    }
  };


  const cur = lMap[actLang] || { langCode: actLang, title: "", content: "", status: "DRAFT", audioUrl: form.id ? `${form.id}_${actLang}.mp3` : "", exactAudioUrl: form.id ? `${form.id}_${actLang}_exact.mp3` : "" };
  const patchCur = (p: any) => { setDirty(true); setLMap((prev) => ({ ...prev, [actLang]: { ...cur, ...p } })); };

  const save = useCallback(async (autoPublish: boolean) => {
    if (!form.id.trim()) return tip("⚠️ 請填寫故事 ID");
    setBusy(true);
    const res = await fetch("/api/reading/cms/stories", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, id: form.id.trim(), cover: form.cover.trim() || `${form.id.trim()}.png`, locales: Object.values(lMap).filter((x: any) => x.title?.trim() || x.content?.trim()), autoPublish }),
    }).then((r) => r.json());
    setBusy(false);
    if (!res.ok) return tip("❌ " + res.error);
    setDirty(false); setSelId(form.id.trim());
    tip(autoPublish ? `✅ 已儲存並發布《${form.id}》！` : `✅ 已存為草稿！`);
    loadAll();
  }, [form, lMap, loadAll, tip]);

  useEffect(() => {
    const fn = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (selId && !busy) save(true); } };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [selId, busy, save]);

  const availableLevels = useMemo(() => Array.from(new Set([...dbLevels.map((l) => l.level), ...stories.map((s) => Number(s.level) || 1), 1, 2, 3, 4, 5])).sort((a, b) => a - b), [dbLevels, stories]);
  const list = useMemo(() => stories.filter((s) => (!fLv || String(s.level) === fLv) && (!fSt || s.status === fSt) && (!fAudio || (fAudio === "MISSING" ? !s.allAudioReady : s.allAudioReady)) && (!q.trim() || s.id.toLowerCase().includes(q.toLowerCase()) || (s.locales || []).some((l: any) => l.title.toLowerCase().includes(q.toLowerCase())))), [stories, fLv, fSt, fAudio, q]);
  const stats = useMemo(() => { const ls = (cur.content || "").split(/\r?\n/).map((x: string) => x.trim()).filter(Boolean); const ch = ls.join("").length; return { p: ls.length, ch, sec: Math.max(3, Math.round(ch * (actLang === "en" ? 0.08 : 0.35))) }; }, [cur.content, actLang]);
  return (
    <div style={{ height: "100vh", overflow: "hidden", display: "flex", flexDirection: "column", background: "#F8FAFC", color: "#0F172A" }}>
      <header style={{ background: "#FFF", borderBottom: "1px solid #E2E8F0", padding: "12px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, position: "sticky", top: 0, zIndex: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}><strong style={{ fontSize: 17 }}>📚 故事書工作台</strong><button type="button" onClick={() => setShowLvModal(true)} style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid #F59E0B", background: "#FFFBEB", color: "#B45309", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>🏷️ 管理等級</button></div>
          <span style={{ fontSize: 12, padding: "2px 8px", borderRadius: 99, background: "#FEF3C7", color: "#B45309", fontWeight: 700 }}>上架 {stories.filter((s) => s.status === "PUBLISHED").length}/{stories.length}</span>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a href="/reading/index.html" target="_blank" rel="noreferrer" style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#FFF", color: "#334155", fontSize: 13, textDecoration: "none" }}>📖 預覽</a>
          <button onClick={() => setShowPronModal(true)} style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #FDE68A", background: "#FFFBEB", color: "#B45309", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>🔊 發音糾音字典</button>
          <button onClick={() => setShowLang(true)} style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#FFF", fontSize: 13, cursor: "pointer" }}>🌐 語種 ({langs.length})</button>
          <button disabled={busy} onClick={async () => { setBusy(true); const r = await fetch("/api/reading/cms/publish", { method: "POST" }).then((x) => x.json()); setBusy(false); tip(r.ok ? `🚀 發布完成（${r.storiesCount} 篇）` : "❌ " + r.error); }} style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#F59E0B", color: "#FFF", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>🚀 同步靜態 JSON</button>
          <button onClick={async () => { await fetch("/api/auth/sign-out", { method: "POST" }); router.push("/login"); }} style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid #FECACA", background: "#FEF2F2", color: "#DC2626", fontSize: 12, cursor: "pointer" }}>登出</button>
        </div>
      </header>

      {toast && <div style={{ position: "fixed", bottom: 20, right: 20, zIndex: 50, background: "#0F172A", color: "#FFF", padding: "10px 16px", borderRadius: 10, fontSize: 13, fontWeight: 700 }}>{toast}</div>}

      <div style={{ maxWidth: 1360, width: "100%", margin: "0 auto", padding: 16, flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "320px 1fr", gap: 16, boxSizing: "border-box" }}>
        <aside style={{ height: "100%", minHeight: 0, background: "#FFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 8, overflow: "hidden", boxSizing: "border-box" }}>
          <button onClick={() => { const id = `story_${String(stories.length + 1).padStart(3, "0")}`; setSelId("__NEW__"); setForm({ id, level: 1, cover: `${id}.png`, status: "PUBLISHED", sortOrder: stories.length + 1 }); setLMap({}); setDirty(false); }} style={{ padding: 9, borderRadius: 8, border: "none", background: "#16A34A", color: "#FFF", fontWeight: 700, cursor: "pointer" }}>+ 新建故事</button>
          <input placeholder="🔍 搜尋 ID 或標題..." value={q} onChange={(e) => setQ(e.target.value)} style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }} />
          <div style={{ display: "flex", gap: 6 }}>
            <select value={fLv} onChange={(e) => setFLv(e.target.value)} style={{ flex: 1, padding: 6, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12 }}>
              <option value="">全部等級</option>{availableLevels.map((v) => <option key={v} value={v}>Lv.{v}</option>)}
            </select>
            <select value={fSt} onChange={(e) => setFSt(e.target.value)} style={{ flex: 1, padding: 6, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12 }}>
              <option value="">全部狀態</option><option value="PUBLISHED">已上架</option><option value="DRAFT">草稿箱</option>
            </select>
            <select value={fAudio} onChange={(e) => setFAudio(e.target.value)} style={{ flex: 1, padding: 6, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12 }}>
              <option value="">全部音頻</option><option value="MISSING">⚠️ 缺音頻</option><option value="READY">🔊 已就緒</option>
            </select>
          </div>
          <StoryLevelSidebar
            list={list}
            allStories={stories}
            dbLevels={dbLevels}
            langs={langs}
            selId={selId}
            isFiltering={Boolean(q.trim() || fLv || fSt || fAudio)}
            onPick={pick}
            onCreateInLevel={(lvNum) => {
              const nextNum = stories.reduce((m, s) => Math.max(m, parseInt(String(s.id).replace(/\D/g, ""), 10) || 0), 0) + 1;
              const id = `story_${String(nextNum).padStart(3, "0")}`;
              setSelId("__NEW__");
              setForm({ id, level: lvNum, cover: `${id}.svg`, status: "PUBLISHED", sortOrder: nextNum });
              setLMap({});
              setDirty(false);
            }}
          />
        </aside>
        <main style={{ height: "100%", minHeight: 0, overflowY: "auto", background: "#FFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 18, boxSizing: "border-box" }}>
          {!selId ? <div style={{ textAlign: "center", padding: 80, color: "#94A3B8" }}>👈 請從左側選擇或新建故事</div> : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 17 }}>{selId === "__NEW__" ? "✨ 新建故事" : `✏️ ${form.id}`}</strong>
                  {dirty && <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 99, background: "#FEF3C7", color: "#B45309", fontWeight: 700 }}>● 未儲存</span>}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => { setDirty(true); setForm({ ...form, status: form.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED" }); }} style={{ padding: "6px 12px", borderRadius: 99, border: "1px solid #CBD5E1", background: form.status === "PUBLISHED" ? "#DCFCE7" : "#F8FAFC", color: form.status === "PUBLISHED" ? "#15803D" : "#64748B", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{form.status === "PUBLISHED" ? "🟢 總表已上架" : "⚪ 總表已下架"}</button>
                  {selId !== "__NEW__" && <button onClick={async () => { if (!confirm(`刪除 ${selId}？`)) return; await fetch(`/api/reading/cms/stories/${selId}`, { method: "DELETE" }); setSelId(""); loadAll(); tip("🗑️ 已刪除"); }} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #FECACA", background: "#FEF2F2", color: "#DC2626", fontSize: 12, cursor: "pointer" }}>刪除</button>}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.5fr 80px", gap: 10 }}>
                <input value={form.id} disabled={selId !== "__NEW__"} onChange={(e) => { setDirty(true); setForm({ ...form, id: e.target.value }); }} placeholder="story_015" style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }} />
                <select value={form.level} onChange={(e) => { setDirty(true); setForm({ ...form, level: Number(e.target.value) }); }} style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }}>{availableLevels.map((v) => <option key={v} value={v}>Lv.{v}</option>)}</select>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {form.cover && <img src={`/reading/assets/covers/${form.cover.replace(/^\/reading\/assets\/covers\//, "")}?r=${coverRev}`} alt="" onError={(e) => { e.currentTarget.style.opacity = "0.25"; }} onLoad={(e) => { e.currentTarget.style.opacity = "1"; }} style={{ width: 34, height: 34, borderRadius: 6, objectFit: "cover", border: "1px solid #CBD5E1", flexShrink: 0 }} />}
                  <input value={form.cover} onChange={(e) => { setDirty(true); setForm({ ...form, cover: e.target.value }); }} placeholder="封面檔名" style={{ flex: 1, minWidth: 0, padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }} />
                  <button type="button" title="根據標題一鍵生成精美 SVG 封面" onClick={async () => {
                    const title = cur.title || form.id;
                    const emoji = prompt("請輸入封面圖示 Emoji（例如 🚪、🤝、🚌）：", "📖");
                    if (emoji === null) return;
                    const r = await fetch("/api/reading/cms/cover-svg", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: form.id, title, emoji }) }).then((x) => x.json());
                    if (r.ok && r.cover) { setDirty(true); setForm({ ...form, cover: r.cover }); setCoverRev((v) => v + 1); tip("🎨 已生成專屬 SVG 封面！"); }
                    else tip("❌ " + (r.error || "生成失敗"));
                  }} style={{ padding: "7px 8px", borderRadius: 8, border: "1px solid #F59E0B", background: "#FFFBEB", color: "#B45309", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>🎨</button>
                </div>
                <input type="number" value={form.sortOrder} onChange={(e) => { setDirty(true); setForm({ ...form, sortOrder: Number(e.target.value) }); }} placeholder="排序" style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }} />
              </div>

              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                  {langs.map((lg) => (
                    <button key={lg.code} onClick={() => setActLang(lg.code)} style={{ padding: "6px 12px", borderRadius: 8, border: actLang === lg.code ? "2px solid #F59E0B" : "1px solid #CBD5E1", background: actLang === lg.code ? "#FFFBEB" : "#FFF", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
                      {lg.label} ({lMap[lg.code]?.status === "PUBLISHED" ? "已上線" : "草稿"})
                    </button>
                  ))}
                </div>

                <div style={{ display: "flex", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
                  <input value={cur.title} onChange={(e) => patchCur({ title: e.target.value })} placeholder={`故事標題 (${actLang.toUpperCase()})`} style={{ flex: 1, minWidth: 200, padding: 9, borderRadius: 8, border: "1px solid #CBD5E1", fontWeight: 700 }} />
                  <button onClick={() => patchCur({ status: cur.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED" })} style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #CBD5E1", background: cur.status === "PUBLISHED" ? "#DCFCE7" : "#FFF", color: cur.status === "PUBLISHED" ? "#15803D" : "#64748B", fontWeight: 700, cursor: "pointer" }}>
                    {cur.status === "PUBLISHED" ? "🟢 本語種：已發布" : "⚪ 本語種：草稿"}
                  </button>
                </div>

                <VoicePickerBar lang={actLang} engine={ttsEngine} voices={voiceMap} sampleText={cur.content || cur.title} voiceDirty={voiceDirty} genBusy={genBusy} onChangeEngine={(eng) => { setTtsEngine(eng); setVoiceDirty(true); }} onChangeVoice={(lg, vid) => { setVoiceMap((prev) => ({ ...prev, [lg]: vid })); setVoiceDirty(true); }} onRebuildStory={async () => {
      if (!form.id || selId === "__NEW__") return;
      setGenBusy(true); tip(`⏳ 正在用新音色重新生成 ${form.id} 的音頻...`);
      try {
        const r = await fetch("/api/reading/generate-assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ storyId: form.id, mode: "all", voices: voiceMap, engine: ttsEngine }) });
        const d = await r.json(); if (!r.ok || !d.ok) throw new Error(d.error || "生成失敗");
        setVoiceDirty(false); setAudioRev((v) => v + 1); await loadAll();
        tip(`✅ 已用新音色重新生成完成（更新 ${d.generatedAudioCount} 個故事音頻、${d.generatedWordCount} 個單詞）`);
      } catch (e: any) { tip("❌ " + (e?.message || "生成失敗")); } finally { setGenBusy(false); }
    }} onTip={tip} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                  <div style={{ background: "#FFF", padding: 8, borderRadius: 8, border: "1px solid #E2E8F0" }}>
                    <input value={cur.audioUrl || ""} onChange={(e) => patchCur({ audioUrl: e.target.value })} placeholder="故事音頻檔名" style={{ width: "100%", padding: 6, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 12, marginBottom: 4, boxSizing: "border-box" }} />
                    {cur.audioUrl && <audio controls preload="none" src={`/reading/assets/audio/${cur.audioUrl}?v=${audioRev}`} style={{ width: "100%", height: 26 }} />}
                  </div>
                  <div style={{ background: "#FFF", padding: 8, borderRadius: 8, border: "1px solid #E2E8F0" }}>
                    <input value={cur.exactAudioUrl || ""} onChange={(e) => patchCur({ exactAudioUrl: e.target.value })} placeholder="精讀音頻檔名" style={{ width: "100%", padding: 6, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 12, marginBottom: 4, boxSizing: "border-box" }} />
                    {cur.exactAudioUrl && <audio controls preload="none" src={`/reading/assets/audio/${cur.exactAudioUrl}?v=${audioRev}`} style={{ width: "100%", height: 26 }} />}
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#64748B", marginBottom: 4 }}>
                  <span>正文（每行一段，共 {stats.p} 段 · {stats.ch} 字 · 約 {stats.sec} 秒）{loadingDetail ? " · ⏳ 載入正文..." : ""}</span>
                  <button onClick={() => { patchCur({ content: (cur.content || "").split(/\r?\n/).map((x: string) => x.trim()).filter(Boolean).join("\n") }); tip("✨ 已清理空行"); }} style={{ background: "none", border: "none", color: "#D97706", fontWeight: 700, cursor: "pointer" }}>✨ 整理空行</button>
                </div>
                <textarea rows={10} value={cur.content} onChange={(e) => patchCur({ content: e.target.value })} style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 15, lineHeight: 1.7, boxSizing: "border-box" }} />
                <WordSegmenter content={cur.content} lang={actLang} onChange={(v) => patchCur({ content: v })} onTip={tip} />
                <details style={{ marginTop: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "8px 10px" }}>
                  <summary style={{ fontSize: 12, fontWeight: 700, color: "#475569", cursor: "pointer" }}>
                    🎯 本篇手工發音糾音覆蓋（僅影響 TTS 合成，不改動畫面文字）{cur.pronunciationMap && Object.keys(cur.pronunciationMap).length > 0 ? ` · 已設 ${Object.keys(cur.pronunciationMap).length} 條` : ""}
                  </summary>
                  <div style={{ marginTop: 6 }}>
                    <textarea
                      rows={2}
                      placeholder={"每行一條，格式：原文=TTS替換讀法（例如：帶著=带着）"}
                      value={Object.entries((cur.pronunciationMap as Record<string, string>) || {}).map(([k, v]) => `${k}=${v}`).join("\n")}
                      onChange={(e) => {
                        const map: Record<string, string> = {};
                        e.target.value.split(/\r?\n/).forEach((line) => {
                          const idx = line.indexOf("=");
                          if (idx > 0) {
                            const k = line.slice(0, idx).trim();
                            const v = line.slice(idx + 1).trim();
                            if (k && v) map[k] = v;
                          }
                        });
                        patchCur({ pronunciationMap: map });
                      }}
                      style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 12, fontFamily: "monospace", boxSizing: "border-box" }}
                    />
                  </div>
                </details>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button disabled={busy} onClick={() => save(false)} style={{ padding: "9px 16px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#FFF", fontWeight: 700, cursor: "pointer" }}>💾 存為草稿</button>
                <button disabled={busy} onClick={() => save(true)} style={{ padding: "9px 20px", borderRadius: 8, border: "none", background: "#16A34A", color: "#FFF", fontWeight: 700, cursor: "pointer" }}>✅ 儲存並發布 (⌘S)</button>
                <button disabled={genBusy || busy || selId === "__NEW__"} onClick={async () => {
                  if (!confirm(`確定強制重新生成 ${form.id} 的全部語言音頻、單詞發音與靜態 JSON 嗎？（將覆蓋舊音頻）`)) return;
                  setGenBusy(true); tip("⏳ 正在儲存並強制重建本篇全部音頻與 JSON...");
                  try {
                    await save(true);
                    const r = await fetch("/api/reading/generate-assets", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ storyId: form.id, mode: "all", voices: voiceMap, engine: ttsEngine }),
                    });
                    const d = await r.json();
                    if (!r.ok || !d.ok) throw new Error(d.error || "強制更新失敗");
                    setAudioRev((v) => v + 1);
                    await loadAll();
                    tip(`✅ ${form.id} 已強制更新完成！重建 ${d.generatedAudioCount} 個故事音頻、${d.generatedWordCount} 個單詞發音及靜態 JSON（${d.engine}）`);
                  } catch (e: any) {
                    tip("❌ " + (e?.message || "強制更新失敗"));
                  } finally {
                    setGenBusy(false);
                  }
                }} style={{ padding: "9px 14px", borderRadius: 8, border: "1px solid #2563EB", background: "#EFF6FF", color: "#1D4ED8", fontWeight: 700, cursor: "pointer" }}>🔄 強制更新本篇音頻與 JSON</button>
                <button disabled={genBusy || busy || selId === "__NEW__"} onClick={async () => {
                  setGenBusy(true); tip(`⏳ 正在為本篇 (${form.id}) 生成缺失音頻與靜態檔...`);
                  try {
                    const r = await fetch("/api/reading/generate-assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ storyId: form.id, mode: "missing", voices: voiceMap, engine: ttsEngine }) });
                    const d = await r.json(); if (!r.ok || !d.ok) throw new Error(d.error || "生成失敗");
                    if (form?.id) delete detailCache.current[form.id]; await loadAll(); tip(`✅ 本篇生成完成！新增 ${d.generatedAudioCount} 個故事音頻、${d.generatedWordCount} 個單詞發音`);
                  } catch (e: any) { tip("❌ " + (e?.message || "生成失敗")); } finally { setGenBusy(false); }
                }} style={{ padding: "9px 14px", borderRadius: 8, border: "none", background: "#D97706", color: "#FFF", fontWeight: 700, cursor: "pointer" }}>{genBusy ? "⏳ 生成中..." : "⚡ 生成本篇缺失音頻"}</button>
                <button disabled={genBusy || busy} onClick={async () => {
                  setGenBusy(true); tip(`⏳ 正在掃描 Lv.${form.level} 所有缺失音頻與靜態檔...`);
                  try {
                    const r = await fetch("/api/reading/generate-assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ level: form.level, mode: "missing", voices: voiceMap, engine: ttsEngine }) });
                    const d = await r.json(); if (!r.ok || !d.ok) throw new Error(d.error || "生成失敗");
                    await loadAll(); tip(`✅ 整級補齊完成！共檢查 ${d.storiesCount} 篇，新增 ${d.generatedAudioCount} 個故事音頻、${d.generatedWordCount} 個單詞發音`);
                  } catch (e: any) { tip("❌ " + (e?.message || "生成失敗")); } finally { setGenBusy(false); }
                }} style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid #D97706", background: "#FFFBEB", color: "#B45309", fontWeight: 700, cursor: "pointer" }}>📦 補齊整級缺失</button>
                <button disabled={genBusy || busy} onClick={async () => {
                  if (!confirm(`確定重建 Lv.${form.level} 整級音頻與靜態檔？`)) return;
                  setGenBusy(true); tip("⏳ 正在重建整級音頻...");
                  try {
                    const r = await fetch("/api/reading/generate-assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ level: form.level, mode: "all", voices: voiceMap, engine: ttsEngine }) });
                    const d = await r.json(); if (!r.ok || !d.ok) throw new Error(d.error || "生成失敗");
                    await loadAll(); tip(`✅ 整級重建完成！共 ${d.storiesCount} 篇故事`);
                  } catch (e: any) { tip("❌ " + (e?.message || "生成失敗")); } finally { setGenBusy(false); }
                }} style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid #F59E0B", background: "#FFFBEB", color: "#B45309", fontWeight: 700, cursor: "pointer" }}>🔄 重建整級音頻</button>
              </div>
            </div>
          )}
        </main>
      </div>

      <LevelManagerModal open={showLvModal} levels={dbLevels} onClose={() => setShowLvModal(false)} onSaved={loadAll} onTip={tip} />
      <PronunciationModal open={showPronModal} langs={langs} onClose={() => setShowPronModal(false)} onTip={tip} />
      {showLang && (
        <div onClick={() => setShowLang(false)} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.45)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <form onClick={(e) => e.stopPropagation()} onSubmit={async (e) => { e.preventDefault(); await fetch("/api/reading/cms/languages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...nl, sortOrder: (langs.length + 1) * 10 }) }); setActLang(nl.code); setNl({ code: "", label: "", bcp47: "" }); setShowLang(false); loadAll(); tip("✅ 已新增語種"); }} style={{ background: "#FFF", borderRadius: 14, padding: 20, width: "100%", maxWidth: 380, display: "flex", flexDirection: "column", gap: 10 }}>
            <strong>🌐 新增語種</strong>
            <input required placeholder="短代碼（如 ja, ko）" value={nl.code} onChange={(e) => setNl({ ...nl, code: e.target.value.toLowerCase() })} style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }} />
            <input required placeholder="顯示名稱（如 日本語）" value={nl.label} onChange={(e) => setNl({ ...nl, label: e.target.value })} style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }} />
            <input required placeholder="BCP-47（如 ja-JP）" value={nl.bcp47} onChange={(e) => setNl({ ...nl, bcp47: e.target.value })} style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" onClick={() => setShowLang(false)} style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#FFF" }}>取消</button>
              <button type="submit" style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#F59E0B", color: "#FFF", fontWeight: 700 }}>確認新增</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
