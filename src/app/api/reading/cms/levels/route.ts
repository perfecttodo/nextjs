import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireReadingAdmin } from "@/lib/reading-admin-guard";
import { publishDbToStaticJson } from "@/lib/reading-cms";

export async function GET() {
  try {
    const levels = await prisma.readingLevel.findMany({
      orderBy: [{ sortOrder: "asc" }, { level: "asc" }],
      include: { _count: { select: { stories: true } } },
    });
    return NextResponse.json({ ok: true, levels });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "讀取等級失敗" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireReadingAdmin();
    if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });

    const body = await req.json();
    const level = Number(body.level);
    if (!Number.isInteger(level) || level < 1) {
      return NextResponse.json({ ok: false, error: "等級編號必須為大於 0 的整數" }, { status: 400 });
    }

    const icon = String(body.icon || "📚").trim();
    const badgeBg = String(body.badgeBg || "#FEF3C7").trim();
    const badgeColor = String(body.badgeColor || "#B45309").trim();
    const enabled = body.enabled !== false;
    const sortOrder = Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : level * 10;
    const rawTitles = body.titles || {};
    const hk = String(rawTitles.hk || `Lv.${level}`).trim();
    const titles = {
      hk,
      tw: String(rawTitles.tw || hk).trim(),
      cn: String(rawTitles.cn || hk).trim(),
      en: String(rawTitles.en || `Lv.${level}`).trim(),
    };

    const saved = await prisma.readingLevel.upsert({
      where: { level },
      update: { icon, titles, badgeBg, badgeColor, enabled, sortOrder },
      create: { level, icon, titles, badgeBg, badgeColor, enabled, sortOrder },
    });

    await publishDbToStaticJson({ forceRebuildAll: false });
    return NextResponse.json({ ok: true, level: saved });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "儲存等級失敗" }, { status: 500 });
  }
}
