"use client";
import React, { useState } from "react";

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

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.48)", zIndex: 60, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#FFF", borderRadius: 16, padding: 20, width: "100%", maxWidth: 620, maxHeight: "88vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontSize: 17 }}>🏷️ 故事等級與課程分級管理</strong>
          <button type="button" onClick={onClose} style={{ border: "none", background: "#F1F5F9", borderRadius: 99, width: 28, height: 28, cursor: "pointer", fontWeight: 700 }}>✕</button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {levels.map((lv) => (
            <div key={lv.level} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 10, border: "1px solid #E2E8F0", opacity: lv.enabled ? 1 : 0.6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ padding: "3px 10px", borderRadius: 99, background: lv.badgeBg, color: lv.badgeColor, fontWeight: 800, fontSize: 12 }}>{lv.icon} {lv.titles?.hk || `Lv.${lv.level}`}</span>
                <span style={{ fontSize: 12, color: "#64748B" }}>({lv.titles?.cn} / {lv.titles?.en}) · {lv._count?.stories ?? 0} 篇</span>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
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
