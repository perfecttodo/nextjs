import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function requireReadingAdmin() {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) {
      return { ok: false as const, status: 401, error: "請先登入帳號", role: null };
    }
    const dbUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, email: true },
    });
    const isAdmin = dbUser?.role === "ADMIN";
    if (!isAdmin) {
      return { ok: false as const, status: 403, error: "無管理員權限", role: dbUser?.role || "USER" };
    }
    return { ok: true as const, user: session.user, role: "ADMIN" };
  } catch {
    return { ok: false as const, status: 401, error: "驗證失敗", role: null };
  }
}
