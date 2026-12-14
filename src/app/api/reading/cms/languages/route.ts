import { requireReadingAdmin } from "@/lib/reading-admin-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { publishDbToStaticJson } from "@/lib/reading-cms";

export async function GET() {
  try {
    const languages = await prisma.readingLanguage.findMany({
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    });
    return NextResponse.json({ ok: true, languages });
  } catch (err: any) {
    // 若遇雲端資料庫冷啟動喚醒超時，自動重試一次
    try {
      const languages = await prisma.readingLanguage.findMany({
        orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
      });
      return NextResponse.json({ ok: true, languages });
    } catch (retryErr: any) {
      return NextResponse.json({ ok: false, error: retryErr?.message || err?.message || "查詢語言失敗" }, { status: 500 });
    }
  }
}

export async function POST(req: NextRequest) {
  try {
  const auth = await requireReadingAdmin(); if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    const body = await req.json();
    const code = String(body.code || "").trim().toLowerCase();
    const label = String(body.label || "").trim();
    const bcp47 = String(body.bcp47 || "").trim();
    if (!code || !label || !bcp47) {
      return NextResponse.json({ ok: false, error: "語言代碼 code、顯示名稱 label 與 bcp47 為必填" }, { status: 400 });
    }
    const lang = await prisma.readingLanguage.upsert({
      where: { code },
      create: {
        code,
        label,
        bcp47,
        enabled: body.enabled !== false,
        sortOrder: Number(body.sortOrder ?? 50),
      },
      update: {
        label,
        bcp47,
        enabled: body.enabled !== false,
        sortOrder: Number(body.sortOrder ?? 50),
      },
    });
    await publishDbToStaticJson({ forceRebuildAll: false }).catch(() => {});
    return NextResponse.json({ ok: true, language: lang });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "保存語言失敗" }, { status: 500 });
  }
}
