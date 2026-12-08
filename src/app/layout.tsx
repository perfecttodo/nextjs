import React from "react";

export const metadata = {
  title: "兒童有聲故事書 · 閱讀與管理系統",
  description: "多語言兒童有聲故事書閱讀器與內容管理後台",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-HK">
      <body style={{ margin: 0, padding: 0 }}>{children}</body>
    </html>
  );
}
