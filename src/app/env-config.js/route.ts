import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
  const scopes = process.env.NEXT_PUBLIC_GOOGLE_SCOPES || 'https://googleapis.com';

  // 直接生成寫入 localStorage 的 JS 程式碼
  const jsContent = `
    (function() {
      localStorage.setItem('GOOGLE_CLIENT_ID', ${JSON.stringify(clientId)});
      localStorage.setItem('GOOGLE_SCOPES', ${JSON.stringify(scopes)});
    })();
  `;

  return new NextResponse(jsContent, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
