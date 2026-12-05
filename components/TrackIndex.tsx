import Link from 'next/link';
import { byTrack, moduleOf, type Track } from '../lib/data';
import { PageHead } from './Sections';

export function TrackIndex({ track, kicker, title, intro }: { track: Track; kicker: string; title: string; intro: string }) {
  const ls = byTrack(track);
  const mods = [...new Set(ls.map((l) => l.module))].sort();
  return (
    <div className="zone-paper"><div className="wrap">
      <PageHead kicker={kicker} title={title}>{intro}</PageHead>
      {mods.map((n) => (
        <section key={n} style={{ ['--m' as string]: `var(--m${n})`, marginTop: 36 }}>
          <h2 className="tag" style={{ marginBottom: 10, color: 'var(--m)' }}>Module {String(n).padStart(2, '0')} · {moduleOf(n)?.title}</h2>
          <ul className="idx">{ls.filter((l) => l.module === n).map((l, i) => <li key={l.id}><Link href={`/${track}/${l.id}/`}><span className="i-n">{String(ls.indexOf(l) + 1).padStart(2, '0')} · {l.stats.runBlocks} runs</span><b>{l.title}</b><span className="s2">{l.summary}</span></Link></li>)}</ul>
        </section>
      ))}
    </div></div>
  );
}
