"use client";
import React, { useState, useEffect } from "react";

export interface LevelItem {
  level: number;
  icon: string;
  titles: { hk: string; tw: string; cn: string; en: string };
  badgeBg: string;
  badgeColor: string;
  enabled: boolean;
  sortOrder: number;
  _count?: { stories: number };
}

interface Props {
  open: boolean;
  levels: LevelItem[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onTip: (msg: string) => void;
}

export default function LevelManagerModal({ open, levels, onClose, onSaved, onTip }: Props) {
  const [genLevel, setGenLevel] = React.useState<number | null>(null);
  const [selectedLevels, setSelectedLevels] = useState<number[]>([]);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [genMode, setGenMode] = useState<"json_only" | "missing_audio" | "force_all">("json_only");

  useEffect(() => {
    if (open && Array.isArray(levels) && levels.length > 0) {
      setSelectedLevels((prev) => {
        const valid = prev.filter((n) => levels.some((l) => Number(l.level) === n));
        return valid.length > 0 ? valid : levels.filter((l) => l.enabled !== false).map((l) => Number(l.level));
      });
    }
  }, [open, levels]);

  const toggleSelectLevel = (lvNumItem: number) => {
    if (genLevel !== null || batchProgress !== null) return;
    setSelectedLevels((prev) =>
      prev.includes(lvNumItem)
        ? prev.filter((x) => x !== lvNumItem)
        : [...prev, lvNumItem].sort((a, b) => a - b)
    );
  };
  const [genBanner, setGenBanner] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [pubLevel, setPubLevel] = React.useState<number | null>(null);
  const [lvNum, setLvNum] = useState(6);
  const [icon, setIcon] = useState("🌟");
  const [hk, setHk] = useState("");
  const [cn, setCn] = useState("");
  const [en, setEn] = useState("");
  const [bg, setBg] = useState("#E0F2FE");
  const [color, setColor] = useState("#0369A1");
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const fillForm = (item: LevelItem) => {
    setLvNum(item.level); setIcon(item.icon || "📚");
    setHk(item.titles?.hk || ""); setCn(item.titles?.cn || ""); setEn(item.titles?.en || "");
    setBg(item.badgeBg || "#FEF3C7"); setColor(item.badgeColor || "#B45309");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    try {
      const res = await fetch("/api/reading/cms/levels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: lvNum, icon, titles: { hk: hk || `Lv.${lvNum}`, tw: hk || `Lv.${lvNum}`, cn: cn || hk || `Lv.${lvNum}`, en: en || `Lv.${lvNum}` }, badgeBg: bg, badgeColor: color, enabled: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "儲存失敗");
      await onSaved(); onTip(`✅ 已儲存等級 Lv.${lvNum}`);
    } catch (err: any) { onTip("❌ " + (err?.message || "儲存失敗")); } finally { setSaving(false); }
  };

  const toggleEnabled = async (item: LevelItem) => {
    await fetch("/api/reading/cms/levels", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...item, enabled: !item.enabled }) });
    await onSaved(); onTip(`${!item.enabled ? "🟢 已啟用" : "⚪ 已停用"} Lv.${item.level}`);
  };

  const handlePublishLevelStories = async (lv: any) => {
    if (pubLevel !== null) return;
    const targetLevel = Number(lv.level);
    const lvName = lv.titles?.hk || `Lv.${targetLevel}`;
    if (!window.confirm(`確定要將「${lvName} (Level ${targetLevel})」下所有已生成音頻的故事語種一鍵上線並發布到前台嗎？`)) return;
    setPubLevel(targetLevel);
    setGenBanner({ ok: true, text: `⏳ 正在將 Level ${targetLevel}（${lvName}）一鍵上線並同步前台...` });
    try {
      const res = await fetch("/api/reading/cms/batch-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: targetLevel, status: "PUBLISHED", requireAudio: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      await onSaved();
      setGenBanner({
        ok: true,
        text: `✅ Level ${targetLevel}（${lvName}）已一鍵上線！共上線 ${data.updatedStories} 篇故事（${data.updatedLocales} 個語種版本）。`,
      });
    } catch (err: any) {
      setGenBanner({ ok: false, text: `❌ Level ${targetLevel} 上線失敗：${err?.message || "錯誤"}` });
    } finally {
      setPubLevel(null);
    }
  };

  const handleFastJsonLevel = async (lv: any) => {
    const targetLevel = Number(lv.level);
    const lvName = lv.titles?.hk || `Lv.${targetLevel}`;
    setGenLevel(targetLevel);
    setGenBanner({ ok: true, text: `⚡ 正在秒級更新 Level ${targetLevel}（${lvName}）的靜態 JSON...` });
    try {
      const listRes = await fetch(`/api/reading/cms/stories?level=${targetLevel}`);
      const listData = await listRes.json().catch(() => ({}));
      const rawList = Array.isArray(listData)
        ? listData
        : (Array.isArray(listData.stories) ? listData.stories : (Array.isArray(listData.items) ? listData.items : (Array.isArray(listData.data) ? listData.data : [])));
      const storyIds = rawList
        .filter((st: any) => st && st.id && Number(st.level) === targetLevel)
        .map((st: any) => String(st.id));
      if (storyIds.length === 0) {
        throw new Error(`Level ${targetLevel} 目前沒有可生成的故事。`);
      }
      const jsonRes = await fetch("/api/reading/generate-assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storyIds, level: targetLevel, mode: "json_only" })
      });
      const jsonData = await jsonRes.json().catch(() => ({}));
      if (!jsonRes.ok || jsonData.ok === false) {
        throw new Error(jsonData.error || `HTTP ${jsonRes.status}`);
      }
      if (typeof onSaved === "function") await onSaved();
      setGenBanner({
        ok: true,
        text: `✅ Level ${targetLevel}（${lvName}）靜態 JSON 更新完成！共刷新 ${storyIds.length} 篇故事（未重跑音頻）。`
      });
      if (typeof onTip === "function") onTip(`✅ Level ${targetLevel} JSON 已同步`);
    } catch (err: any) {
      setGenBanner({ ok: false, text: `❌ Level ${targetLevel} JSON 更新失敗：${err?.message || "請稍後重試"}` });
    } finally {
      setGenLevel(null);
    }
  };

  const handleForceGenerateLevel = async (lv: any) => {
    if (genLevel !== null) return;
    const targetLevel = Number(lv.level);
    if (!Number.isFinite(targetLevel) || targetLevel <= 0) return;

    const lvName = lv.titles?.hk || `Lv.${targetLevel}`;
    if (!window.confirm(`確定要強制重新生成「${lvName} (Level ${targetLevel})」所屬故事的音頻與靜態 JSON 嗎？（僅處理 Level ${targetLevel}）`)) return;

    setGenLevel(targetLevel);
    setGenBanner({ ok: true, text: `⏳ 正在篩選並強制生成 Level ${targetLevel}（${lvName}）的音頻與 JSON，請稍候...` });

    try {
      const listRes = await fetch(`/api/reading/cms/stories?level=${targetLevel}`);
      const listData = await listRes.json().catch(() => ({}));
      const rawList = Array.isArray(listData)
        ? listData
        : (Array.isArray(listData.stories) ? listData.stories : (Array.isArray(listData.items) ? listData.items : (Array.isArray(listData.data) ? listData.data : [])));

      const storyIds = rawList
        .filter((st: any) => st && st.id && Number(st.level) === targetLevel)
        .map((st: any) => String(st.id));

      if (storyIds.length === 0) {
        throw new Error(`Level ${targetLevel} 目前沒有可生成的故事，已中止操作以保護其他等級。`);
      }

      // 步驟 1：先秒級寫入靜態 JSON，讓文字與雙字詞分詞立即生效
      setGenBanner({ ok: true, text: `⚡ [步驟 1/2] 正在優先生成 Level ${targetLevel}（${lvName}）的靜態 JSON（共 ${storyIds.length} 篇）...` });
      const jsonRes = await fetch("/api/reading/generate-assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storyIds, level: targetLevel, mode: "json_only" })
      });
      const jsonData = await jsonRes.json().catch(() => ({}));
      if (!jsonRes.ok || jsonData.ok === false) {
        throw new Error(`靜態 JSON 生成失敗：${jsonData.error || `HTTP ${jsonRes.status}`}`);
      }

      // 步驟 2：逐篇串行生成音頻並更新時間軸，避免超時
      let levelAudioCount = 0;
      for (let i = 0; i < storyIds.length; i++) {
        const sid = storyIds[i];
        setGenBanner({
          ok: true,
          text: `✅ JSON 已更新！🔊 [步驟 2/2] 正在生成 Level ${targetLevel} 音頻（${i + 1}/${storyIds.length}：${sid}）...`
        });
        const genRes = await fetch("/api/reading/generate-assets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storyId: sid, level: targetLevel, mode: "all", force: true, engine: "edge" })
        });
        const genData = await genRes.json().catch(() => ({}));
        if (!genRes.ok || genData.ok === false) {
          throw new Error(`${sid} 音頻生成失敗（JSON 已更新）：${genData.error || `HTTP ${genRes.status}`}`);
        }
        levelAudioCount += Number(genData.generatedAudioCount ?? 0);
      }

      setGenBanner({
        ok: true,
        text: `✅ Level ${targetLevel}（${lvName}）已完成「先 JSON、後音頻」全量更新！共處理 ${storyIds.length} 篇（${storyIds.join(", ")}），新生成 ${levelAudioCount} 個音頻。`
      });
    } catch (err: any) {
      setGenBanner({
        ok: false,
        text: `❌ Level ${targetLevel} 生成失敗：${err?.message || "請稍後重試"}`
      });
    } finally {
      setGenLevel(null);
    }
  };

  const handleBatchForceGenerate = async () => {
    if (genLevel !== null || batchProgress !== null) return;
    const targets = levels
      .filter((l) => selectedLevels.includes(Number(l.level)))
      .sort((a, b) => Number(a.level) - Number(b.level));

    if (targets.length === 0) {
      setGenBanner({ ok: false, text: "⚠️ 請先勾選至少一個要生成的 Level！" });
      return;
    }

    const labelStr = targets
      .map((t) => `Lv.${t.level}（${t.titles?.hk || `Level ${t.level}`}）`)
      .join("、");
    const modeLabel = genMode === "json_only" ? "【僅更新靜態 JSON（秒級）】" : (genMode === "missing_audio" ? "【更新 JSON + 補齊缺失音頻】" : "【強制重算 JSON + 全量音頻】");
    if (!window.confirm(`確定要以 ${modeLabel} 模式處理以下 ${targets.length} 個等級嗎？\n\n${labelStr}`)) {
      return;
    }

    let totalStories = 0;
    let totalAudios = 0;

    try {
      for (let idx = 0; idx < targets.length; idx++) {
        const item = targets[idx];
        const targetLevel = Number(item.level);
        const lvName = item.titles?.hk || `Lv.${targetLevel}`;
        setGenLevel(targetLevel);
        setBatchProgress({ current: idx + 1, total: targets.length });
        setGenBanner({
          ok: true,
          text: `⏳ [${idx + 1}/${targets.length}] 正在強制生成 Level ${targetLevel}（${lvName}）的音頻與 JSON（Edge-TTS），請稍候...`
        });

        const listRes = await fetch(`/api/reading/cms/stories?level=${targetLevel}`);
        const listData = await listRes.json().catch(() => ({}));
        const rawList = Array.isArray(listData)
          ? listData
          : (Array.isArray(listData.stories) ? listData.stories : (Array.isArray(listData.items) ? listData.items : (Array.isArray(listData.data) ? listData.data : [])));

        const storyIds = rawList
          .filter((st: any) => st && st.id && Number(st.level) === targetLevel)
          .map((st: any) => String(st.id));

        if (storyIds.length === 0) continue;

        // 步驟 1：先秒級更新本等級靜態 JSON
        setGenBanner({
          ok: true,
          text: `⚡ [${idx + 1}/${targets.length}] 步驟 1/2：優先更新 Level ${targetLevel}（${lvName}）的靜態 JSON...`
        });
        const jsonRes = await fetch("/api/reading/generate-assets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storyIds, level: targetLevel, mode: "json_only" })
        });
        const jsonData = await jsonRes.json().catch(() => ({}));
        if (!jsonRes.ok || jsonData.ok === false) {
          throw new Error(`Level ${targetLevel} JSON 失敗：${jsonData.error || `HTTP ${jsonRes.status}`}`);
        }

        // 步驟 2：僅在非 json_only 模式下執行逐篇音頻生成
        if (genMode !== "json_only") {
          const audioMode = genMode === "force_all" ? "all" : "missing";
          for (let i = 0; i < storyIds.length; i++) {
            const sid = storyIds[i];
            setGenBanner({
              ok: true,
              text: `🔊 [${idx + 1}/${targets.length}] 步驟 2/2：Level ${targetLevel} JSON 已就緒，正在${genMode === "force_all" ? "強制重算" : "補齊"}音頻（${i + 1}/${storyIds.length}：${sid}）...`
            });
            const genRes = await fetch("/api/reading/generate-assets", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ storyId: sid, level: targetLevel, mode: audioMode, force: genMode === "force_all", engine: "edge" })
            });
            const genData = await genRes.json().catch(() => ({}));
            if (!genRes.ok || genData.ok === false) {
              throw new Error(`Level ${targetLevel}（${sid}）音頻失敗：${genData.error || `HTTP ${genRes.status}`}`);
            }
            totalAudios += Number(genData.generatedAudioCount ?? 0);
          }
        }

        totalStories += storyIds.length;
      }

      if (typeof onSaved === "function") await onSaved();
      setGenBanner({
        ok: true,
        text: `🎉 批量強制生成完成！共處理 ${targets.length} 個等級（${totalStories} 篇故事），新合成 ${totalAudios} 個 Edge-TTS 音頻與最新靜態 JSON。`
      });
      onTip(`✅ 已完成 ${targets.length} 個等級的音頻與 JSON 批量重建`);
    } catch (err: any) {
      setGenBanner({
        ok: false,
        text: `❌ 批量生成中斷：${err?.message || "請稍後重試"}`
      });
    } finally {
      setGenLevel(null);
      setBatchProgress(null);
    }
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.48)", zIndex: 60, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#FFF", borderRadius: 16, padding: 20, width: "100%", maxWidth: 800, maxHeight: "88vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontSize: 17 }}>🏷️ 故事等級與課程分級管理</strong>
          <button type="button" onClick={onClose} style={{ border: "none", background: "#F1F5F9", borderRadius: 99, width: 28, height: 28, cursor: "pointer", fontWeight: 700 }}>✕</button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "9px 12px", borderRadius: 10, background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: "#334155" }}>
              已選 {selectedLevels.length} / {levels.length} 項（{levels.filter((l) => selectedLevels.includes(Number(l.level))).reduce((acc, l) => acc + Number(l._count?.stories ?? 0), 0)} 篇）：
            </span>
            <button
              type="button"
              disabled={genLevel !== null || batchProgress !== null}
              onClick={() => setSelectedLevels(levels.map((l) => Number(l.level)))}
              style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid #CBD5E1", background: "#FFF", color: "#334155", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
            >
              全選全部
            </button>
            <button
              type="button"
              disabled={genLevel !== null || batchProgress !== null}
              onClick={() => setSelectedLevels(levels.filter((l) => l.enabled !== false).map((l) => Number(l.level)))}
              style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid #CBD5E1", background: "#FFF", color: "#0369A1", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
            >
              僅選已啟用
            </button>
            <button
              type="button"
              disabled={genLevel !== null || batchProgress !== null}
              onClick={() => setSelectedLevels([])}
              style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid #CBD5E1", background: "#FFF", color: "#64748B", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
            >
              清空
            </button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <select
              value={genMode}
              disabled={genLevel !== null || batchProgress !== null}
              onChange={(e) => setGenMode(e.target.value as any)}
              style={{
                padding: "5px 8px",
                borderRadius: 8,
                border: "1px solid #CBD5E1",
                background: "#FFF",
                color: "#1E293B",
                fontSize: 11.5,
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              <option value="json_only">📄 僅更新 JSON（秒級）</option>
              <option value="missing_audio">🔊 JSON + 補齊缺失音頻</option>
              <option value="force_all">⚡ JSON + 強制重算全量音頻</option>
            </select>
            <button
              type="button"
              disabled={genLevel !== null || batchProgress !== null || selectedLevels.length === 0}
              onClick={handleBatchForceGenerate}
              style={{
                padding: "6px 12px",
                borderRadius: 8,
                border: "none",
                background: selectedLevels.length === 0 || genLevel !== null ? "#94A3B8" : (genMode === "json_only" ? "#059669" : "#D97706"),
                color: "#FFF",
                fontSize: 12,
                fontWeight: 800,
                cursor: selectedLevels.length === 0 || genLevel !== null ? "not-allowed" : "pointer",
                whiteSpace: "nowrap"
              }}
            >
              {batchProgress
                ? `⏳ 批量執行中 (${batchProgress.current}/${batchProgress.total})...`
                : (genMode === "json_only"
                    ? `📄 批量更新 JSON（已選 ${selectedLevels.length} 項）`
                    : `⚡ 執行批量生成（已選 ${selectedLevels.length} 項）`)}
            </button>
          </div>
        </div>
        {genBanner && (
          <div style={{ padding: "8px 12px", borderRadius: 10, background: genBanner.ok ? "#ECFDF5" : "#FEF2F2", border: `1.5px solid ${genBanner.ok ? "#6EE7B7" : "#FCA5A5"}`, color: genBanner.ok ? "#065F46" : "#B91C1C", fontSize: 12, fontWeight: 800 }}>
            {genBanner.text}
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {levels.map((lv) => (
            <div key={lv.level} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 10, border: selectedLevels.includes(Number(lv.level)) ? "1.5px solid #F59E0B" : "1px solid #E2E8F0", background: selectedLevels.includes(Number(lv.level)) ? "#FFFBEB66" : "#FFF", opacity: lv.enabled ? 1 : 0.6 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", userSelect: "none" }}>
                <input
                  type="checkbox"
                  checked={selectedLevels.includes(Number(lv.level))}
                  disabled={genLevel !== null || batchProgress !== null}
                  onChange={() => toggleSelectLevel(Number(lv.level))}
                  title="勾選此等級以加入批量生成"
                  style={{ width: 16, height: 16, accentColor: "#D97706", cursor: "pointer" }}
                />
                <span style={{ padding: "3px 10px", borderRadius: 99, background: lv.badgeBg, color: lv.badgeColor, fontWeight: 800, fontSize: 12 }}>{lv.icon} {lv.titles?.hk || `Lv.${lv.level}`}</span>
                <span style={{ fontSize: 12, color: "#64748B" }}>({lv.titles?.cn} / {lv.titles?.en}) · {lv._count?.stories ?? 0} 篇</span>
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                type="button"
                disabled={genLevel !== null || batchProgress !== null}
                onClick={() => handleFastJsonLevel(lv)}
                style={{
                  padding: "5px 9px",
                  borderRadius: 7,
                  border: "1px solid #6EE7B7",
                  background: genLevel === lv.level ? "#D1FAE5" : "#ECFDF5",
                  color: "#065F46",
                  fontSize: 11.5,
                  fontWeight: 800,
                  cursor: genLevel !== null || batchProgress !== null ? "not-allowed" : "pointer",
                  whiteSpace: "nowrap",
                  marginRight: 6
                }}
              >
                {genLevel === lv.level ? "⏳ 處理中..." : "📄 僅更新 JSON"}
              </button>
              <button
                  type="button"
                  disabled={genLevel !== null}
                  onClick={() => handleForceGenerateLevel(lv)}
                  style={{ padding: "4px 9px", borderRadius: 6, border: "1px solid #F59E0B", background: genLevel === lv.level ? "#FEF3C7" : "#FFFBEB", color: "#B45309", fontSize: 12, fontWeight: 800, cursor: genLevel !== null ? "not-allowed" : "pointer", whiteSpace: "nowrap" }}
                >
                  {genLevel === lv.level ? "⏳ 生成中..." : "⚡ 強制生成音頻與 JSON"}
                </button>
                <button
                  type="button"
                  disabled={pubLevel !== null}
                  onClick={() => handlePublishLevelStories(lv)}
                  style={{ padding: "4px 9px", borderRadius: 6, border: "none", background: "#16A34A", color: "#FFF", fontSize: 12, fontWeight: 800, cursor: pubLevel !== null ? "wait" : "pointer", whiteSpace: "nowrap" }}
                >
                  {pubLevel === lv.level ? "⏳ 上線中..." : "🚀 本級一鍵上線"}
                </button>
                <button type="button" onClick={() => fillForm(lv)} style={{ padding: "4px 9px", borderRadius: 6, border: "1px solid #CBD5E1", background: "#FFF", fontSize: 12, cursor: "pointer" }}>編輯</button>
                <button type="button" onClick={() => toggleEnabled(lv)} style={{ padding: "4px 9px", borderRadius: 6, border: "1px solid #CBD5E1", background: lv.enabled ? "#DCFCE7" : "#F1F5F9", color: lv.enabled ? "#15803D" : "#64748B", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{lv.enabled ? "已啟用" : "已停用"}</button>
              </div>
            </div>
          ))}
        </div>
        <form onSubmit={handleSave} style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <strong style={{ fontSize: 13, color: "#92400E" }}>➕ 新增或更新等級（輸入已有編號即為編輯）</strong>
          <div style={{ display: "grid", gridTemplateColumns: "80px 70px 1fr 1fr", gap: 8 }}>
            <input type="number" min={1} required value={lvNum} onChange={(e) => setLvNum(Number(e.target.value))} placeholder="等級號" style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }} />
            <input required value={icon} onChange={(e) => setIcon(e.target.value)} placeholder="圖示" style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1", textAlign: "center" }} />
            <input required value={hk} onChange={(e) => setHk(e.target.value)} placeholder="繁體名稱（如 Lv.6 成語故事）" style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }} />
            <input value={cn} onChange={(e) => setCn(e.target.value)} placeholder="簡體名稱（如 Lv.6 成语故事）" style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 90px 90px 110px", gap: 8, alignItems: "center" }}>
            <input value={en} onChange={(e) => setEn(e.target.value)} placeholder="英文名稱（如 Lv.6 Idioms）" style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1" }} />
            <label style={{ fontSize: 11, color: "#64748B", display: "flex", alignItems: "center", gap: 4 }}>背景 <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} /></label>
            <label style={{ fontSize: 11, color: "#64748B", display: "flex", alignItems: "center", gap: 4 }}>文字 <input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
            <button disabled={saving} type="submit" style={{ padding: "8px 12px", borderRadius: 8, border: "none", background: "#D97706", color: "#FFF", fontWeight: 700, cursor: "pointer" }}>{saving ? "儲存中..." : "💾 儲存等級"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
