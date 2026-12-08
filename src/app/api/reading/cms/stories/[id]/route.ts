import { requireReadingAdmin } from "@/lib/reading-admin-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { publishDbToStaticJson } from "@/lib/reading-cms";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const story = await prisma.readingStory.findUnique({
    where: { id },
    include: { locales: { include: { language: true } } },
  });
  if (!story) return NextResponse.json({ ok: false, error: "找不到該故事" }, { status: 404 });
  return NextResponse.json({ ok: true, story });
}

/** 刪除整篇故事或指定單一語言版本，並自動重新發布靜態 JSON 清理殘留檔 */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
  const auth = await requireReadingAdmin(); if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    const { id } = await ctx.params;
    const { searchParams } = new URL(req.url);
    const langCode = searchParams.get("lang");

    if (langCode) {
      await prisma.readingStoryLocale.delete({
        where: { storyId_langCode: { storyId: id, langCode } },
      });
    } else {
      await prisma.readingStory.delete({ where: { id } });
    }

    const published = await publishDbToStaticJson();
    return NextResponse.json({ ok: true, published });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "刪除失敗" }, { status: 500 });
  }
}
