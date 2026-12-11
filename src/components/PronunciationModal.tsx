"use client";
import React, { useEffect, useState } from "react";

export interface PronRule {
  id: string;
  langCode: string;
  sourceText: string;
  targetText: string;
  note?: string | null;
  enabled: boolean;
}

interface Props {
  open: boolean;
  langs: Array<{ code: string; label: string }>;
  onClose: () => void;
  onTip: (msg: string) => void;
}

export default function PronunciationModal({ open, langs, onClose, onTip }: Props) {
  const [rules, setRules] = useState<PronRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterLang, setFilterLang] = useState<string>("ALL");
  const [newRule, setNewRule] = useState({ langCode: "tw", sourceText: "", targetText: "", note: "" });
  const [saving, setSaving] = useState(false);

  const loadRules = async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/reading/pronunciation");
      const d = await r.json();
      if (d.ok) setRules(d.rules || []);
    } catch {
      onTip("❌ 載入發音糾音字典失敗");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) loadRules();
  }, [open]);

  if (!open) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRule.sourceText.trim() || !newRule.targetText.trim()) {
      onTip("⚠️ 請填寫原文詞組與替換讀音");
      return;
    }
    setSaving(true);
    try {
      const r = await fetch("/api/reading/pronunciation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newRule),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "儲存失敗");
      setNewRule({ ...newRule, sourceText: "", targetText: "", note: "" });
      await loadRules();
      onTip(`✅ 已儲存糾音規則：${d.rule.sourceText} → ${d.rule.targetText}`);
    } catch (err: any) {
      onTip("❌ " + (err?.message || "儲存失敗"));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (rule: PronRule) => {
    try {
      const r = await fetch("/api/reading/pronunciation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...rule, enabled: !rule.enabled }),
      });
      const d = await r.json();
      if (d.ok) {
        setRules((prev) => prev.map((x) => (x.id === rule.id ? d.rule : x)));
        onTip(d.rule.enabled ? `✅ 已啟用「${rule.sourceText}」` : `⚪ 已停用「${rule.sourceText}」`);
      }
    } catch {
      onTip("❌ 狀態切換失敗");
    }
  };

  const handleDelete = async (rule: PronRule) => {
    if (!confirm(`確定刪除糾音規則「${rule.sourceText} → ${rule.targetText}」？`)) return;
    try {
      const r = await fetch(`/api/reading/pronunciation?id=${encodeURIComponent(rule.id)}`, { method: "DELETE" });
      const d = await r.json();
      if (d.ok) {
        setRules((prev) => prev.filter((x) => x.id !== rule.id));
        onTip("🗑️ 已刪除規則");
      }
    } catch {
      onTip("❌ 刪除失敗");
    }
  };

  const previewSpeak = (text: string, langCode: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = langCode === "en" ? "en-US" : langCode === "hk" ? "zh-HK" : langCode === "cn" ? "zh-CN" : "zh-TW";
    window.speechSynthesis.speak(u);
  };

  const visibleRules = filterLang === "ALL" ? rules : rules.filter((r) => r.langCode === filterLang);

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.45)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ background: "#FFF", borderRadius: 16, width: "100%", maxWidth: 760, maxHeight: "88vh", display: "flex", flexDirection: "column", boxShadow: "0 20px 50px rgba(0,0,0,0.2)", overflow: "hidden" }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #E2E8F0", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#F8FAFC" }}>
          <div>
            <strong style={{ fontSize: 16, color: "#0F172A" }}>🔊 全域 TTS 發音糾音字典</strong>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>僅在生成 MP3 音頻時自動替換送入 TTS 的文字，前台畫面保持原字不變</div>
          </div>
          <button onClick={onClose} style={{ border: "none", background: "#E2E8F0", borderRadius: 8, padding: "6px 12px", fontWeight: 700, cursor: "pointer" }}>✕ 關閉</button>
        </div>

        <form onSubmit={handleAdd} style={{ padding: "14px 20px", borderBottom: "1px solid #E2E8F0", background: "#FFFBEB", display: "grid", gridTemplateColumns: "110px 1fr 1fr 1.2fr auto", gap: 8, alignItems: "center" }}>
          <select value={newRule.langCode} onChange={(e) => setNewRule({ ...newRule, langCode: e.target.value })} style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}>
            <option value="*">🌐 全語種 (*)</option>
            {langs.map((l) => (
              <option key={l.code} value={l.code}>{l.code} ({l.label})</option>
            ))}
          </select>
          <input value={newRule.sourceText} onChange={(e) => setNewRule({ ...newRule, sourceText: e.target.value })} placeholder="原文詞組（如：帶著）" style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }} />
          <input value={newRule.targetText} onChange={(e) => setNewRule({ ...newRule, targetText: e.target.value })} placeholder="TTS 替換讀音（如：带着）" style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }} />
          <input value={newRule.note} onChange={(e) => setNewRule({ ...newRule, note: e.target.value })} placeholder="備註（選填）" style={{ padding: 8, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }} />
          <button disabled={saving} type="submit" style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: "#D97706", color: "#FFF", fontWeight: 700, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" }}>
            {saving ? "儲存中..." : "➕ 新增規則"}
          </button>
        </form>

        <div style={{ padding: "10px 20px", borderBottom: "1px solid #F1F5F9", display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "#64748B", fontWeight: 600 }}>篩選語種：</span>
          {["ALL", "*", ...langs.map((l) => l.code)].map((code) => (
            <button key={code} type="button" onClick={() => setFilterLang(code)} style={{ padding: "3px 10px", borderRadius: 99, border: "1px solid #CBD5E1", background: filterLang === code ? "#0F172A" : "#FFF", color: filterLang === code ? "#FFF" : "#334155", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
              {code === "ALL" ? `全部 (${rules.length})` : code === "*" ? "全語種 (*)" : code}
            </button>
          ))}
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "12px 20px" }}>
          {loading ? (
            <div style={{ textAlign: "center", padding: 32, color: "#94A3B8" }}>載入中...</div>
          ) : visibleRules.length === 0 ? (
            <div style={{ textAlign: "center", padding: 32, color: "#94A3B8" }}>尚無對應糾音規則</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid #E2E8F0", color: "#64748B" }}>
                  <th style={{ padding: "8px 6px" }}>語種</th>
                  <th style={{ padding: "8px 6px" }}>原文</th>
                  <th style={{ padding: "8px 6px" }}>TTS 替換讀法</th>
                  <th style={{ padding: "8px 6px" }}>備註</th>
                  <th style={{ padding: "8px 6px", textAlign: "right" }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {visibleRules.map((r) => (
                  <tr key={r.id} style={{ borderBottom: "1px solid #F1F5F9", opacity: r.enabled ? 1 : 0.5 }}>
                    <td style={{ padding: "8px 6px" }}><span style={{ padding: "2px 7px", borderRadius: 6, background: "#F1F5F9", fontWeight: 700, fontSize: 11 }}>{r.langCode}</span></td>
                    <td style={{ padding: "8px 6px", fontWeight: 700, color: "#0F172A" }}>{r.sourceText}</td>
                    <td style={{ padding: "8px 6px", fontWeight: 700, color: "#059669" }}>→ {r.targetText}</td>
                    <td style={{ padding: "8px 6px", color: "#64748B", fontSize: 12 }}>{r.note || "-"}</td>
                    <td style={{ padding: "8px 6px", textAlign: "right", whiteSpace: "nowrap" }}>
                      <button type="button" onClick={() => previewSpeak(r.targetText, r.langCode)} title="系統語音試聽" style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid #CBD5E1", background: "#FFF", fontSize: 11, cursor: "pointer", marginRight: 4 }}>🔉 試聽</button>
                      <button type="button" onClick={() => handleToggle(r)} style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid #CBD5E1", background: r.enabled ? "#DCFCE7" : "#F8FAFC", color: r.enabled ? "#15803D" : "#64748B", fontSize: 11, fontWeight: 700, cursor: "pointer", marginRight: 4 }}>
                        {r.enabled ? "已啟用" : "已停用"}
                      </button>
                      <button type="button" onClick={() => handleDelete(r)} style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid #FECACA", background: "#FEF2F2", color: "#DC2626", fontSize: 11, cursor: "pointer" }}>刪除</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
