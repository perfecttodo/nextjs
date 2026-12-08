import React from "react";
import { redirect } from "next/navigation";
import { requireReadingAdmin } from "@/lib/reading-admin-guard";

export default async function ReadingAdminLayout({ children }: { children: React.ReactNode }) {
  const authRes = await requireReadingAdmin();
  if (!authRes.ok) {
    if (authRes.status === 403) {
      // 普通使用者已登入但非管理員：直接送回前台故事閱讀器，完全看不到後台界面
      redirect("/reading/index.html");
    }
    redirect("/login?callbackUrl=/admin/reading");
  }
  return <>{children}</>;
}
