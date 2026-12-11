import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const DEFAULT_RULES = [
  { langCode: "tw", sourceText: "帶著", targetText: "带着", note: "避免繁體「著」在國語 TTS 中誤讀為 zhù/zháo" },
  { langCode: "tw", sourceText: "看著", targetText: "看着", note: "助詞輕聲 zhe" },
  { langCode: "tw", sourceText: "笑著", targetText: "笑着", note: "助詞輕聲 zhe" },
  { langCode: "tw", sourceText: "走著", targetText: "走着", note: "助詞輕聲 zhe" },
  { langCode: "tw", sourceText: "拿著", targetText: "拿着", note: "助詞輕聲 zhe" },
  { langCode: "tw", sourceText: "背著", targetText: "背着", note: "助詞輕聲 zhe" },
  { langCode: "tw", sourceText: "跟著", targetText: "跟着", note: "助詞輕聲 zhe" },
  { langCode: "tw", sourceText: "聽著", targetText: "听着", note: "助詞輕聲 zhe" },
];

export async function GET() {
  try {
    const count = await prisma.readingPronunciationRule.count();
    if (count === 0) {
      for (const r of DEFAULT_RULES) {
        await prisma.readingPronunciationRule.upsert({
          where: { langCode_sourceText: { langCode: r.langCode, sourceText: r.sourceText } },
          update: {},
          create: r,
        });
      }
    }
    const rules = await prisma.readingPronunciationRule.findMany({
      orderBy: [{ langCode: "asc" }, { createdAt: "desc" }],
    });
    return NextResponse.json({ ok: true, rules });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "讀取糾音字典失敗" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const langCode = String(body.langCode || "tw").trim();
    const sourceText = String(body.sourceText || "").trim();
    const targetText = String(body.targetText || "").trim();
    const note = body.note ? String(body.note).trim() : null;
    const enabled = body.enabled !== undefined ? Boolean(body.enabled) : true;

    if (!sourceText || !targetText) {
      return NextResponse.json({ ok: false, error: "原文與替換發音不能為空" }, { status: 400 });
    }

    const rule = await prisma.readingPronunciationRule.upsert({
      where: { langCode_sourceText: { langCode, sourceText } },
      update: { targetText, note, enabled },
      create: { langCode, sourceText, targetText, note, enabled },
    });
    return NextResponse.json({ ok: true, rule });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "儲存糾音規則失敗" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ ok: false, error: "缺少規則 ID" }, { status: 400 });
    await prisma.readingPronunciationRule.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "刪除糾音規則失敗" }, { status: 500 });
  }
}
