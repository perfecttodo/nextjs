"use client";
import React, { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const callbackUrl = params.get("callbackUrl") || "/admin/reading";

  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint = isRegister ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email";
      const payload = isRegister ? { name: name || email.split("@")[0], email, password } : { email, password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || data?.error || (isRegister ? "註冊失敗" : "帳號或密碼錯誤"));
      const isAdmin = data?.user?.role === "ADMIN"; router.push(isAdmin ? callbackUrl : "/reading/index.html");
      router.refresh();
    } catch (err: any) {
      setError(err?.message || "操作失敗，請重試");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#FFFBEB", padding: 16, fontFamily: "system-ui,sans-serif" }}>
      <form onSubmit={handleSubmit} style={{ width: "100%", maxWidth: 380, background: "#FFFFFF", border: "2px solid #FDE68A", borderRadius: 20, padding: 28, boxShadow: "0 12px 32px rgba(120,53,15,0.1)" }}>
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div style={{ fontSize: 36, marginBottom: 6 }}>🔐</div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 900, color: "#78350F" }}>
            {isRegister ? "註冊管理員帳號" : "故事書後台管理登入"}
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "#92400E" }}>登入後即可管理多語言故事與發布靜態資源</p>
        </div>

        {error && (
          <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#DC2626", padding: "8px 12px", borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
            ⚠️ {error}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {isRegister && (
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 4 }}>顯示名稱</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="管理員" style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #CBD5E1", fontSize: 14 }} />
            </div>
          )}
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 4 }}>電子郵箱</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.com" style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #CBD5E1", fontSize: 14 }} />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 4 }}>密碼（至少 8 位）</label>
            <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #CBD5E1", fontSize: 14 }} />
          </div>
          <button type="submit" disabled={loading} style={{ marginTop: 6, width: "100%", padding: "11px 16px", borderRadius: 10, border: "none", background: "#F59E0B", color: "#FFFFFF", fontSize: 15, fontWeight: 900, cursor: "pointer" }}>
            {loading ? "⏳ 處理中..." : isRegister ? "建立帳號並進入後台" : "登入後台"}
          </button>
        </div>

        <div style={{ marginTop: 16, textAlign: "center" }}>
          <button type="button" onClick={() => { setIsRegister(!isRegister); setError(""); }} style={{ background: "none", border: "none", color: "#D97706", fontSize: 13, fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>
            {isRegister ? "已有帳號？返回登入" : "首次使用？點此註冊管理員帳號"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: "center" }}>載入中...</div>}>
      <LoginForm />
    </Suspense>
  );
}
