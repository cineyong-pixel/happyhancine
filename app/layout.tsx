import type { Metadata, Viewport } from 'next';
import './globals.css';
import './secondary.css';
import './home-hub.css';
import './porch.css';
import './train.css';
import './wishes.css';
import './wish-links.css';
import './refinement.css';
import './today-home.css';
export const metadata: Metadata = {
  title: '모아집 · 다정한 우리 가족 앱',
  description: '작은 약속이 모여, 다정한 우리집. 가족의 약속, 일정, 용돈과 추억을 한곳에 모아요.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/favicon.svg', apple: '/icon-192.png' },
  appleWebApp: { capable: true, title: '모아집', statusBarStyle: 'default' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#F8F7F3' };
export default function RootLayout({children}: Readonly<{children:React.ReactNode}>) {
  return <html lang="ko"><body>{children}</body></html>;
}
import './promise.css';import './story.css';import './rail.css';import './moa.css';
import './visibility.css';
import './section-visibility.css';
