import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { requireReadingAdmin } from "@/lib/reading-admin-guard";

const PALETTE = ["#F59E0B", "#10B981", "#3B82F6", "#8B5CF6", "#EC4899", "#0EA5E9"];

export async function POST(req: NextRequest) {
  try {
    const auth = await requireReadingAdmin();
    if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });

    const body = await req.json();
    const id = String(body.id || "story_new").trim();
    const title = String(body.title || id).trim().slice(0, 14);
    const emoji = String(body.emoji || "📖").trim();
    const color = PALETTE[Math.abs(id.split("").reduce((a, c) => a + c.charCodeAt(0), 0)) % PALETTE.length];

    const fileName = `${id}.svg`;
    const coversDir = path.join(process.cwd(), "public", "reading", "assets", "covers");
    await fs.mkdir(coversDir, { recursive: true });

    const svg = `<svg xmlns="http://w3.org" viewBox="0 0 320 200"><rect width="320" height="200" rx="24" fill="${color}"/><circle cx="160" cy="84" r="46" fill="rgba(255,255,255,0.25)"/><text x="160" y="102" font-size="54" text-anchor="middle">${emoji}</text><text x="160" y="166" font-size="20" font-weight="bold" fill="#FFF" text-anchor="middle" font-family="sans-serif">${title}</text></svg>`;
    await fs.writeFile(path.join(coversDir, fileName), svg, "utf-8");

    return NextResponse.json({ ok: true, cover: fileName });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "生成封面失敗" }, { status: 500 });
  }
}
