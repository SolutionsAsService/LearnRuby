'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Gem } from './Gem';

const MAIN = [['/curriculum/', 'Curriculum'], ['/handbook/', 'Handbook'], ['/rails/', 'Rails Foundry'], ['/workshop/', 'Workshop'], ['/atlas/', 'Atlas'], ['/projects/', 'Projects'], ['/reference/', 'Reference']] as const;
const MORE = [['/stack/', 'Stack map'], ['/graph/', 'Knowledge graph'], ['/playground/', 'Playground'], ['/build-log/', 'Build log'], ['/search/', 'Search'], ['/about/', 'About']] as const;

export function SiteHeader() {
  const path = usePathname() || '/';
  const cur = (h: string) => (path.startsWith(h) ? 'page' : undefined);
  return (
    <header className="site-h">
      <div className="wrap">
        <Link href="/" className="brand" aria-label="RubyForge home"><Gem mini /> <span>RUBYFORGE<small>THE RUBY ENGINEERING WORKSHOP</small></span></Link>
        <nav className="nav" aria-label="Main">
          {MAIN.map(([h, t]) => <Link key={h} href={h} aria-current={cur(h)}>{t}</Link>)}
          <details className="more"><summary>More ▾</summary><div>{MORE.map(([h, t]) => <Link key={h} href={h} aria-current={cur(h)}>{t}</Link>)}</div></details>
        </nav>
        <details className="burger"><summary aria-label="Menu">MENU</summary><div>{[...MAIN, ...MORE].map(([h, t]) => <Link key={h} href={h}>{t}</Link>)}</div></details>
      </div>
    </header>
  );
}
export function SiteFooter() {
  return (
    <footer className="site-f"><div className="wrap">
      <div className="cols">
        <div><h2>RubyForge</h2><p>An engineering workshop for Ruby and Rails. Lesson output is recorded from real Ruby runs, never typed in.</p></div>
        <div><h2>Learn</h2><Link href="/curriculum/">Curriculum</Link><br /><Link href="/handbook/">Ruby Handbook</Link><br /><Link href="/rails/">Rails Foundry</Link><br /><Link href="/projects/">Projects</Link></div>
        <div><h2>Practise</h2><Link href="/workshop/">Code Workshop</Link><br /><Link href="/playground/">Playground</Link><br /><Link href="/reference/">Reference Desk</Link><br /><Link href="/build-log/">Build log</Link></div>
        <div><h2>Explore</h2><Link href="/atlas/">Architecture Atlas</Link><br /><Link href="/graph/">Knowledge graph</Link><br /><Link href="/stack/">Stack map</Link><br /><Link href="/about/">About &amp; method</Link></div>
      </div>
      <p className="mono" style={{ marginTop: 24 }}>Open source · Ruby 3.3 · Rails 8.x · progress stays in your browser</p>
    </div></footer>
  );
}
