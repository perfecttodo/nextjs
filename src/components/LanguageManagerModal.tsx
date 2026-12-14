"use client";
import React, { useState } from "react";

interface Props {
  open: boolean;
  langs: any[];
  stories: any[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onSelectLang?: (code: string) => void;
  onTip: (msg: string) => void;
}

const PRESET_LANGS = [
  { code: "ja", label: "日本語", bcp47: "ja-JP" },
  { code: "ko", label: "한국어", bcp47: "ko-KR" },
  { code: "fr", label: "Français", bcp47: "fr-FR" },
  { code: "es", label: "Español", bcp47: "es-ES" },
  { code: "de", label: "Deutsch", bcp47: "de-DE" },
];

const VOICE_HINT: Record<string, string> = {
  hk: "Edge 曉佳 / Mac Sinji",
  tw: "Edge 曉臻 / Mac Meijia",
  cn: "Edge 曉曉 / Mac Tingting",
  en: "Edge Ana / Mac Junior",
  ja: "Edge 七海 / Mac Kyoko",
  ko: "Edge SunHi / Mac Yuna",
};

export default function LanguageManagerModal({
  open,
  langs = [],
  stories = [],
  onClose,
  onSaved,
  onSelectLang,
  onTip,
}: Props) {
  const [code, setCode] = useState("");
  const [label, setLabel] = useState("");
  const [bcp47, setBcp47] = useState("");
  const [sortOrder, setSortOrder] = useState<number>(60);
  const [saving, setSaving] = useState(false);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [genLangCode, setGenLangCode] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [comboLang, setComboLang] = useState<string>("ja");
  const [comboLevel, setComboLevel] = useState<string>("");
  const [requireAudioOnly, setRequireAudioOnly] = useState<boolean>(true);
  const [batchStatusBusy, setBatchStatusBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const handleBatchStatus = async (overrideLang?: string, overrideLevel?: string, targetStatus: "PUBLISHED" | "DRAFT" = "PUBLISHED") => {
    if (batchStatusBusy) return;
    const useLang = overrideLang !== undefined ? overrideLang : comboLang;
    const useLevel = overrideLevel !== undefined ? overrideLevel : comboLevel;
    if (!useLang && !useLevel) {
      setBanner({ ok: false, text: "⚠️ 請選擇要批量上線的「語種」或「級別」！" });
      return;
    }
    const scopeLabel = [
      useLevel ? `Level ${useLevel}` : "全站所有級別",
      useLang ? `語種 [${useLang}]` : "所有已啟用語種"
    ].join(" + ");
    const actionText = targetStatus === "PUBLISHED" ? "一鍵上線並發布到前台" : "批量設為草稿（下線）";

    if (!window.confirm(`確定要將「${scopeLabel}」${actionText}嗎？`)) return;

    setBatchStatusBusy(true);
    setBanner({ ok: true, text: `⏳ 正在處理「${scopeLabel}」${actionText}，請稍候...` });
    try {
      const res = await fetch("/api/reading/cms/batch-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          langCode: useLang || null,
          level: useLevel ? Number(useLevel) : null,
          status: targetStatus,
          requireAudio: requireAudioOnly,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      await onSaved();
      const skipMsg = data.skippedNoAudio > 0 ? `（已自動跳過 ${data.skippedNoAudio} 條無音頻草稿）` : "";
      setBanner({
        ok: true,
        text: `✅ 「${scopeLabel}」操作完成！共更新 ${data.updatedLocales} 條語種紀錄（涉及 ${data.updatedStories} 篇故事）並同步前台${skipMsg}。`,
      });
      onTip(`✅ 已完成「${scopeLabel}」批量${targetStatus === "PUBLISHED" ? "上線" : "下線"}`);
    } catch (e: any) {
      setBanner({ ok: false, text: "❌ 批量狀態更新失敗：" + (e?.message || "請稍後重試") });
    } finally {
      setBatchStatusBusy(false);
    }
  };

  const handlePublishLanguages = async () => {
    if (publishing) return;
    setPublishing(true);
    setBanner({ ok: true, text: "⏳ 正在發布最新語種設定與索引到前台，請稍候..." });
    try {
      const res = await fetch("/api/reading/cms/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceRebuildAll: false }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      await onSaved();
      setBanner({ ok: true, text: "✅ 語種已成功發布到前台！請在前台閱讀器按 Cmd+Shift+R 重新整理查看新語種。" });
      onTip("✅ 語種與靜態配置已發布到前台");
    } catch (e: any) {
      setBanner({ ok: false, text: "❌ 發布失敗：" + (e?.message || "請稍後重試") });
    } finally {
      setPublishing(false);
    }
  };

  if (!open) return null;

  const totalStories = Array.isArray(stories) ? stories.length : 0;

  const getLangStats = (langCode: string) => {
    let textCount = 0;
    let audioCount = 0;
    for (const st of stories || []) {
      const loc = (st.locales || []).find((l: any) => l.langCode === langCode);
      if (loc) {
        textCount++;
        if (loc.audioUrl || loc.hasAudio) audioCount++;
      }
    }
    return { textCount, audioCount };
  };

  const handleToggleEnabled = async (item: any) => {
    if (busyCode) return;
    if (item.enabled && langs.filter((x) => x.enabled).length <= 1) {
      setBanner({ ok: false, text: "⚠️ 至少必須保留一個啟用中的語種！" });
      return;
    }
    setBusyCode(item.code);
    try {
      const res = await fetch("/api/reading/cms/languages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: item.code,
          label: item.label,
          bcp47: item.bcp47,
          enabled: !item.enabled,
          sortOrder: item.sortOrder ?? 50,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "更新失敗");
      await onSaved();
      onTip(`✅ 已${!item.enabled ? "啟用" : "停用"}語種「${item.label}」並同步前台選單`);
    } catch (e: any) {
      setBanner({ ok: false, text: "❌ " + (e?.message || "狀態切換失敗") });
    } finally {
      setBusyCode(null);
    }
  };

  const handleMoveOrder = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= langs.length || busyCode) return;
    const cur = langs[idx];
    const swap = langs[targetIdx];
    setBusyCode(cur.code);
    try {
      const curOrder = (targetIdx + 1) * 10;
      const swapOrder = (idx + 1) * 10;
      await Promise.all([
        fetch("/api/reading/cms/languages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: cur.code, label: cur.label, bcp47: cur.bcp47, enabled: cur.enabled, sortOrder: curOrder }),
        }),
        fetch("/api/reading/cms/languages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: swap.code, label: swap.label, bcp47: swap.bcp47, enabled: swap.enabled, sortOrder: swapOrder }),
        }),
      ]);
      await onSaved();
      onTip(`✅ 已調整「${cur.label}」排序順序`);
    } catch (e: any) {
      setBanner({ ok: false, text: "❌ 排序更新失敗：" + (e?.message || "錯誤") });
    } finally {
      setBusyCode(null);
    }
  };

  const handleBatchGenerateLang = async (item: any) => {
    if (genLangCode) return;
    if (!window.confirm(`確定要為「${item.label} (${item.code})」批量生成全站 ${totalStories} 篇故事的音頻與靜態 JSON 嗎？（僅生成此語種，不影響其他語言）`)) return;

    setGenLangCode(item.code);
    const levels = Array.from(new Set((stories || []).map((s: any) => Number(s.level)).filter((n) => n > 0))).sort((a, b) => a - b);
    let totalGenAudio = 0;

    try {
      for (let i = 0; i < levels.length; i++) {
        const lv = levels[i];
        setBanner({
          ok: true,
          text: `⏳ 正在生成「${item.label} (${item.code})」Level ${lv} 音頻與 JSON（進度 ${i + 1}/${levels.length}）...`,
        });
        const res = await fetch("/api/reading/generate-assets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: lv, lang: item.code, force: true }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.ok === false) throw new Error(data.error || `Level ${lv} HTTP ${res.status}`);
        totalGenAudio += Number(data.generatedAudioCount || 0);
      }
      await onSaved();
      setBanner({
        ok: true,
        text: `✅ 「${item.label} (${item.code})」全站音頻與靜態 JSON 生成完成！共新生成 ${totalGenAudio} 個故事音檔。`,
      });
    } catch (e: any) {
      setBanner({
        ok: false,
        text: `❌ 「${item.label}」生成中斷：${e?.message || "請稍後重試"}`,
      });
    } finally {
      setGenLangCode(null);
    }
  };

  const handleAddOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toLowerCase();
    if (!cleanCode || !label.trim() || !bcp47.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/reading/cms/languages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: cleanCode,
          label: label.trim(),
          bcp47: bcp47.trim(),
          enabled: true,
          sortOrder: Number(sortOrder) || (langs.length + 1) * 10,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "保存失敗");
      setCode("");
      setLabel("");
      setBcp47("");
      setSortOrder((langs.length + 2) * 10);
      await onSaved();
      if (onSelectLang) onSelectLang(cleanCode);
      setBanner({ ok: true, text: `✅ 已保存語種「${label.trim()} (${cleanCode})」並同步前台選單！` });
    } catch (e: any) {
      setBanner({ ok: false, text: "❌ " + (e?.message || "保存失敗") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.48)", zIndex: 60, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#FFF", borderRadius: 16, padding: 20, width: "100%", maxWidth: 740, maxHeight: "88vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: 14, boxShadow: "0 20px 40px rgba(0,0,0,0.22)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <strong style={{ fontSize: 17, color: "#0F172A" }}>🌐 全局語種與多語音管理中心</strong>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>管理前台語音切換順序、啟停狀態、語料覆蓋率與單語種全站音頻一鍵生成</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              disabled={publishing}
              onClick={handlePublishLanguages}
              style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "#16A34A", color: "#FFF", fontSize: 12, fontWeight: 800, cursor: publishing ? "wait" : "pointer", whiteSpace: "nowrap" }}
            >
              {publishing ? "⏳ 發布中..." : "🚀 發布語種到前台"}
            </button>
            <button type="button" onClick={onClose} style={{ border: "none", background: "#F1F5F9", borderRadius: 99, width: 30, height: 30, cursor: "pointer", fontWeight: 700 }}>✕</button>
          </div>
        </div>

        {banner && (
          <div style={{ padding: "8px 12px", borderRadius: 10, background: banner.ok ? "#ECFDF5" : "#FEF2F2", border: `1.5px solid ${banner.ok ? "#6EE7B7" : "#FCA5A5"}`, color: banner.ok ? "#065F46" : "#B91C1C", fontSize: 12, fontWeight: 800 }}>
            {banner.text}
          </div>
        )}

        <div style={{ background: "#FFFBEB", border: "1.5px solid #FDE68A", borderRadius: 12, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            <strong style={{ fontSize: 13, color: "#92400E" }}>🎯 組合篩選一鍵上線（按語種 / 按級別 / 語種＋級別）</strong>
            <label style={{ fontSize: 11, color: "#78350F", fontWeight: 700, display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
              <input type="checkbox" checked={requireAudioOnly} onChange={(e) => setRequireAudioOnly(e.target.checked)} />
              僅上線已生成音頻的故事（防呆保護）
            </label>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <select value={comboLang} onChange={(e) => setComboLang(e.target.value)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #FCD34D", background: "#FFF", fontSize: 12, fontWeight: 700, color: "#78350F" }}>
              <option value="">🌐 全部已啟用語種</option>
              {langs.filter((x: any) => x.enabled).map((x: any) => (
                <option key={x.code} value={x.code}>{x.label} ({x.code})</option>
              ))}
            </select>
            <select value={comboLevel} onChange={(e) => setComboLevel(e.target.value)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #FCD34D", background: "#FFF", fontSize: 12, fontWeight: 700, color: "#78350F" }}>
              <option value="">🏷️ 全部等級 (Level 1~5)</option>
              {Array.from(new Set((stories || []).map((s: any) => Number(s.level)).filter((n) => n > 0))).sort((a, b) => a - b).map((lv) => (
                <option key={lv} value={String(lv)}>Level {lv}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={batchStatusBusy || (!comboLang && !comboLevel)}
              onClick={() => handleBatchStatus(comboLang, comboLevel, "PUBLISHED")}
              style={{ padding: "6px 14px", borderRadius: 8, border: "none", background: "#16A34A", color: "#FFF", fontSize: 12, fontWeight: 900, cursor: batchStatusBusy ? "wait" : "pointer", whiteSpace: "nowrap" }}
            >
              {batchStatusBusy ? "⏳ 處理中..." : "🚀 一鍵上線並發布"}
            </button>
            <button
              type="button"
              disabled={batchStatusBusy || (!comboLang && !comboLevel)}
              onClick={() => handleBatchStatus(comboLang, comboLevel, "DRAFT")}
              style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#FFF", color: "#64748B", fontSize: 12, fontWeight: 700, cursor: batchStatusBusy ? "wait" : "pointer", whiteSpace: "nowrap" }}
            >
              📥 批量下線
            </button>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {langs.map((item: any, idx: number) => {
            const st = getLangStats(item.code);
            const isFullText = totalStories > 0 && st.textCount >= totalStories;
            const isFullAudio = totalStories > 0 && st.audioCount >= totalStories;
            return (
              <div key={item.code} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 12px", borderRadius: 12, border: "1px solid #E2E8F0", background: item.enabled ? "#FFFFFF" : "#F8FAFC", opacity: item.enabled ? 1 : 0.65, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <button type="button" disabled={idx === 0 || !!busyCode} onClick={() => handleMoveOrder(idx, -1)} title="上移排序" style={{ border: "1px solid #CBD5E1", background: "#FFF", borderRadius: 4, fontSize: 10, padding: "0 5px", cursor: idx === 0 ? "default" : "pointer", opacity: idx === 0 ? 0.35 : 1 }}>↑</button>
                    <button type="button" disabled={idx === langs.length - 1 || !!busyCode} onClick={() => handleMoveOrder(idx, 1)} title="下移排序" style={{ border: "1px solid #CBD5E1", background: "#FFF", borderRadius: 4, fontSize: 10, padding: "0 5px", cursor: idx === langs.length - 1 ? "default" : "pointer", opacity: idx === langs.length - 1 ? 0.35 : 1 }}>↓</button>
                  </div>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <strong style={{ fontSize: 14, color: "#1E293B" }}>{item.label}</strong>
                      <code style={{ fontSize: 11, padding: "1px 6px", borderRadius: 6, background: "#F1F5F9", color: "#475569", fontWeight: 700 }}>{item.code}</code>
                      <span style={{ fontSize: 11, color: "#94A3B8" }}>({item.bcp47})</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 11, padding: "1px 7px", borderRadius: 99, fontWeight: 700, background: isFullText ? "#DCFCE7" : "#FEF3C7", color: isFullText ? "#15803D" : "#B45309" }}>
                        📝 語料 {st.textCount}/{totalStories}
                      </span>
                      <span style={{ fontSize: 11, padding: "1px 7px", borderRadius: 99, fontWeight: 700, background: isFullAudio ? "#DBEAFE" : "#F1F5F9", color: isFullAudio ? "#1D4ED8" : "#64748B" }}>
                        🔊 音頻 {st.audioCount}/{totalStories}
                      </span>
                      {VOICE_HINT[item.code] && (
                        <span style={{ fontSize: 11, color: "#64748B" }}>🎙️ {VOICE_HINT[item.code]}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {item.enabled && st.textCount > 0 && (
                    <button
                      type="button"
                      disabled={!!genLangCode}
                      onClick={() => handleBatchGenerateLang(item)}
                      style={{ padding: "5px 10px", borderRadius: 7, border: "1px solid #F59E0B", background: genLangCode === item.code ? "#FEF3C7" : "#FFFBEB", color: "#B45309", fontSize: 12, fontWeight: 800, cursor: genLangCode ? "not-allowed" : "pointer", whiteSpace: "nowrap" }}
                    >
                      {genLangCode === item.code ? "⏳ 生成中..." : "⚡ 生成全站音頻"}
                    </button>
                  )}
                  {item.enabled && st.textCount > 0 && (
                    <button
                      type="button"
                      disabled={batchStatusBusy}
                      onClick={() => handleBatchStatus(item.code, "", "PUBLISHED")}
                      style={{ padding: "5px 10px", borderRadius: 7, border: "none", background: "#16A34A", color: "#FFF", fontSize: 12, fontWeight: 800, cursor: batchStatusBusy ? "wait" : "pointer", whiteSpace: "nowrap" }}
                    >
                      🚀 一鍵上線
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setCode(item.code);
                      setLabel(item.label);
                      setBcp47(item.bcp47);
                      setSortOrder(item.sortOrder ?? 50);
                    }}
                    style={{ padding: "5px 9px", borderRadius: 7, border: "1px solid #CBD5E1", background: "#FFF", fontSize: 12, cursor: "pointer" }}
                  >
                    編輯
                  </button>
                  <button
                    type="button"
                    disabled={!!busyCode}
                    onClick={() => handleToggleEnabled(item)}
                    style={{ padding: "5px 10px", borderRadius: 7, border: "1px solid #CBD5E1", background: item.enabled ? "#DCFCE7" : "#F1F5F9", color: item.enabled ? "#15803D" : "#64748B", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                  >
                    {item.enabled ? "已啟用" : "已停用"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleAddOrUpdate} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            <strong style={{ fontSize: 13, color: "#0F172A" }}>➕ 新增或編輯語種（輸入已有代碼即為更新）</strong>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {PRESET_LANGS.map((pr) => (
                <button
                  key={pr.code}
                  type="button"
                  onClick={() => { setCode(pr.code); setLabel(pr.label); setBcp47(pr.bcp47); }}
                  style={{ padding: "2px 8px", borderRadius: 99, border: "1px solid #CBD5E1", background: "#FFF", fontSize: 11, fontWeight: 700, color: "#334155", cursor: "pointer" }}
                >
                  + {pr.label} ({pr.code})
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "100px 1fr 120px 90px", gap: 8 }}>
            <input required placeholder="代碼 (ja/ko)" value={code} onChange={(e) => setCode(e.target.value.toLowerCase())} style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }} />
            <input required placeholder="顯示名稱（如 日本語）" value={label} onChange={(e) => setLabel(e.target.value)} style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }} />
            <input required placeholder="BCP-47 (ja-JP)" value={bcp47} onChange={(e) => setBcp47(e.target.value)} style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }} />
            <input type="number" placeholder="排序" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }} />
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" onClick={onClose} style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#FFF", fontSize: 13, cursor: "pointer" }}>關閉</button>
            <button disabled={saving} type="submit" style={{ padding: "7px 16px", borderRadius: 8, border: "none", background: "#0284C7", color: "#FFF", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>
              {saving ? "儲存中..." : "💾 儲存並同步前台"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
