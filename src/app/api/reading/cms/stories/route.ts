import fs from "fs";
import path from "path";
import { requireReadingAdmin } from "@/lib/reading-admin-guard";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calcContentHash, publishDbToStaticJson } from "@/lib/reading-cms";

/** 查詢全部故事與各語言獨立狀態 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const level = searchParams.get("level");
  const q = searchParams.get("q")?.trim();

  const stories = await prisma.readingStory.findMany({
    where: {
      ...(level ? { level: Number(level) } : {}),
      ...(q
        ? {
            OR: [
              { id: { contains: q, mode: "insensitive" } },
              { locales: { some: { title: { contains: q, mode: "insensitive" } } } },
            ],
          }
        : {}),
    },
    include: {
      locales: {
        select: {
          id: true,
          langCode: true,
          title: true,
          status: true,
          audioUrl: true,
          exactAudioUrl: true,
        },
        orderBy: { langCode: "asc" },
      },
    },
    orderBy: [{ level: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
  });

  const audioDir = path.join(process.cwd(), "public", "reading", "assets", "audio");
  const enriched = stories.map((s) => {
    const locs = (s.locales || []).map((l) => {
      const fn = l.audioUrl || `${s.id}_${l.langCode}.mp3`;
      const hasAudio = fs.existsSync(path.join(audioDir, fn));
      return { ...l, hasAudio };
    });
    const allAudioReady = locs.length > 0 && locs.every((l) => l.hasAudio);
    return { ...s, locales: locs, allAudioReady };
  });
  return NextResponse.json({ ok: true, stories: enriched });
}

/** 新增或更新故事與多語言純文本版本（支援單個語言獨立設為 PUBLISHED / DRAFT） */
export async function POST(req: NextRequest) {
  try {
  const auth = await requireReadingAdmin(); if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    const body = await req.json();
    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ ok: false, error: "缺少故事 ID（例如 story_015）" }, { status: 400 });
    }

    const level = Number(body.level || 1);
    const cover = String(body.cover || `${id}.png`).trim();
    const status = body.status === "DRAFT" ? "DRAFT" : "PUBLISHED";
    const sortOrder = Number(body.sortOrder ?? 0);
    const localesInput: Array<{
      langCode: string;
      title: string;
      content: string;
      status?: string;
      audioUrl?: string;
      exactAudioUrl?: string;
      pronunciationMap?: Record<string, string> | null;
    }> = Array.isArray(body.locales) ? body.locales : [];

    const story = await prisma.readingStory.upsert({
      where: { id },
      create: {
        id,
        level,
        cover,
        status,
        sortOrder,
        publishedAt: status === "PUBLISHED" ? new Date() : null,
      },
      update: {
        level,
        cover,
        status,
        sortOrder,
        ...(status === "PUBLISHED" ? { publishedAt: new Date() } : {}),
      },
    });

    for (const loc of localesInput) {
      const langCode = String(loc.langCode || "").trim().toLowerCase();
      const title = String(loc.title || "").trim();
      const content = String(loc.content || "").trim();
      if (!langCode || !title) continue;

      const locStatus = loc.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT";
      const contentHash = calcContentHash(content);
      const pronunciationMap = (loc.pronunciationMap && typeof loc.pronunciationMap === "object" && !Array.isArray(loc.pronunciationMap)) ? loc.pronunciationMap : undefined;

      await prisma.readingStoryLocale.upsert({
        where: { storyId_langCode: { storyId: id, langCode } },
        create: {
          storyId: id,
          langCode,
          title,
          content,
          status: locStatus,
          contentHash,
          audioUrl: loc.audioUrl || `${id}_${langCode}.mp3`,
          exactAudioUrl: loc.exactAudioUrl || `${id}_${langCode}_exact.mp3`,
          ...(pronunciationMap ? { pronunciationMap } : {}),
        },
        update: {
          title,
          content,
          status: locStatus,
          contentHash,
          ...(loc.audioUrl ? { audioUrl: loc.audioUrl } : {}),
          ...(loc.exactAudioUrl ? { exactAudioUrl: loc.exactAudioUrl } : {}),
          ...(loc.pronunciationMap !== undefined ? { pronunciationMap: (loc.pronunciationMap && Object.keys(loc.pronunciationMap).length > 0) ? loc.pronunciationMap : Prisma.JsonNull } : {}),
        },
      });
    }

    const pubResult = body.autoPublish !== false ? await publishDbToStaticJson({ storyIds: [id] }) : null;
    return NextResponse.json({ ok: true, story, published: pubResult });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "儲存故事失敗" }, { status: 500 });
  }
}
