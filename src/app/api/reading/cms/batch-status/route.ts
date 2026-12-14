import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { requireReadingAdmin } from "@/lib/reading-admin-guard";
import { publishDbToStaticJson } from "@/lib/reading-cms";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireReadingAdmin();
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const targetStatus = body.status === "DRAFT" ? "DRAFT" : "PUBLISHED";
    const level = body.level !== undefined && body.level !== "" && body.level !== null ? Number(body.level) : null;
    const langCode = body.langCode ? String(body.langCode).trim().toLowerCase() : null;
    const requireAudio = body.requireAudio !== false; // 預設開啟防呆：上線時自動跳過無音頻的半成品

    if (!level && !langCode) {
      return NextResponse.json({ ok: false, error: "請至少指定「語種」或「級別」其中一項篩選條件" }, { status: 400 });
    }

    const matchingLocales = await prisma.readingStoryLocale.findMany({
      where: {
        ...(langCode ? { langCode } : {}),
        ...(level ? { story: { level } } : {}),
      },
      include: { story: { select: { id: true, level: true, status: true } } },
    });

    const audioDir = path.join(process.cwd(), "public", "reading", "assets", "audio");
    const validLocaleIds: string[] = [];
    const touchedStoryIds = new Set<string>();
    let skippedNoAudio = 0;

    for (const loc of matchingLocales) {
      if (targetStatus === "PUBLISHED") {
        const hasContent = Boolean(loc.content && loc.content.trim().length > 0);
        if (!hasContent) {
          skippedNoAudio++;
          continue;
        }
        if (requireAudio) {
          const mp3File = path.join(audioDir, `${loc.storyId}_${loc.langCode}.mp3`);
          const hasAudio = Boolean(loc.audioUrl) || fs.existsSync(mp3File);
          if (!hasAudio) {
            skippedNoAudio++;
            continue;
          }
        }
      }
      validLocaleIds.push(loc.id);
      touchedStoryIds.add(loc.storyId);
    }

    if (validLocaleIds.length > 0) {
      await prisma.readingStoryLocale.updateMany({
        where: { id: { in: validLocaleIds } },
        data: { status: targetStatus },
      });
    }

    const storyIdList = Array.from(touchedStoryIds);
    if (storyIdList.length > 0) {
      if (targetStatus === "PUBLISHED") {
        // 同步確保所屬故事主表也設為 PUBLISHED，前台才能立即顯示
        await prisma.readingStory.updateMany({
          where: { id: { in: storyIdList } },
          data: { status: "PUBLISHED" },
        });
      } else {
        // 若下線後該故事已無任何 PUBLISHED 語種，則同步將故事主表設為 DRAFT
        for (const sid of storyIdList) {
          const pubCount = await prisma.readingStoryLocale.count({
            where: { storyId: sid, status: "PUBLISHED" },
          });
          if (pubCount === 0) {
            await prisma.readingStory.update({ where: { id: sid }, data: { status: "DRAFT" } });
          }
        }
      }

      // 精準增量發布受影響的故事與對應 Level 靜態 JSON
      await publishDbToStaticJson({ storyIds: storyIdList, forceRebuildAll: false });
    }

    return NextResponse.json({
      ok: true,
      targetStatus,
      updatedLocales: validLocaleIds.length,
      updatedStories: storyIdList.length,
      skippedNoAudio,
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "批量更新上線狀態失敗" }, { status: 500 });
  }
}
