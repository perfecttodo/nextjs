import { requireReadingAdmin } from "@/lib/reading-admin-guard";
import { NextRequest, NextResponse } from "next/server";
import { publishDbToStaticJson } from "@/lib/reading-cms";

export async function POST(req: NextRequest) {
  try {
  const auth = await requireReadingAdmin(); if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    const body = await req.json().catch(() => ({}));
    const result = await publishDbToStaticJson({ forceRebuildAll: Boolean(body?.forceRebuildAll) });
    return NextResponse.json({ ok: true, ...result });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "發布靜態 JSON 失敗" }, { status: 500 });
  }
}
