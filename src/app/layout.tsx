import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: '映记 · 个人影视记录', description: '收藏作品，也收藏当时的自己。' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN" data-theme="dark"><body>{children}</body></html>;
}
