import Link from 'next/link';
import { PageHead } from '../../components/Sections';
import { atlas } from '../../lib/data';
export const metadata = { title: 'Architecture Atlas', description: 'Ten interactive diagrams: the Ruby runtime, YJIT, the garbage collector, the object model, the Rails request, database connections, background jobs, services, APIs and deployment.' };
export default function Page() {
  return (
    <main>
      <PageHead kicker="Architecture Atlas" title="How it fits together">{atlas.length} interactive diagrams. Click any component to read what it is for and how it works inside.</PageHead>
      <div className="wrap" style={{ marginTop: 20 }}>
        <ul className="idx">{atlas.map((d, i) => (
          <li key={d.id} style={{ ['--m' as string]: `var(--m${(i % 8) + 1})` }}><Link href={`/atlas/${d.id}/`}><span className="i-n">PLATE {String(i + 1).padStart(2, '0')} · {d.nodes.length} components</span><b>{d.title}</b><span className="s2">{d.intro}</span></Link></li>))}</ul>
      </div>
    </main>
  );
}
