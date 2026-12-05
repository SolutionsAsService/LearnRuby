import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter-tight';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import './globals.css';
import { SiteHeader, SiteFooter } from '../components/SiteChrome';

const BASE = 'https://learnruby.shadw.app';
export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  title: { default: 'RubyForge: the Ruby engineering workshop', template: '%s · RubyForge' },
  description: 'Learn Ruby, master Rails, build production software. Every lesson example is run on real Ruby and its output recorded.',
  openGraph: { title: 'RubyForge', description: 'Write beautiful code. Build something real.', images: [{ url: `${BASE}/og.png`, width: 1200, height: 630 }], type: 'website' },
  twitter: { card: 'summary_large_image', images: [`${BASE}/og.png`] },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#111111' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <SiteHeader />
        <div id="main">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
