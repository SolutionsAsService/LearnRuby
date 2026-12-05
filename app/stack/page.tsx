import Link from 'next/link';
import { PageHead } from '../../components/Sections';
import { Diagram } from '../../components/Diagram';
import { stack, byTrack, lessonUrl } from '../../lib/data';
export const metadata = { title: 'Stack Integration Map', description: 'Where Ruby fits beside Next.js, TypeScript, Node.js, Postgres, Redis and Docker, and when not to use it.' };
export default function Page() {
  return (
    <main>
      <PageHead kicker="Stack integration map" title="Ruby beside what you already run">Introduce Ruby where it earns its place, without replacing infrastructure that works. Click a component for the Ruby angle.</PageHead>
      <div className="wrap" style={{ marginTop: 16 }}>
        <Diagram id="stackmap" nodes={stack.nodes} edges={stack.edges} viewBox={stack.viewBox ?? [0, 0, 1000, 560]} initial="ruby" />
        <h2 className="tag muted" style={{ margin: '40px 0 10px' }}>When to choose what</h2>
        <ul className="idx">{stack.choose.map((c) => <li key={c.when}><div style={{ padding: 14, border: '1px solid var(--line)', background: 'var(--card)', height: '100%' }}><span className="tag" style={{ color: 'var(--ruby-ink)' }}>Pick {c.pick}</span><p style={{ margin: '6px 0' }}><b>{c.when}</b></p><p className="muted" style={{ margin: 0, fontSize: 15 }}>{c.why}</p></div></li>)}</ul>
        <h2 className="tag muted" style={{ margin: '40px 0 10px' }}>How services talk</h2>
        <ul className="idx">{stack.patterns.map((c) => <li key={c.name}><div style={{ padding: 14, border: '1px solid var(--line)', background: 'var(--card)', height: '100%' }}><b style={{ fontSize: 20 }}>{c.name}</b><p style={{ margin: '6px 0' }}><b>Use for:</b> {c.use}</p><p style={{ margin: '0 0 6px' }}><b>Avoid when:</b> {c.avoid}</p><p className="muted" style={{ margin: 0, fontSize: 15 }}>{c.note}</p></div></li>)}</ul>
        <h2 className="tag muted" style={{ margin: '40px 0 10px' }}>Lessons</h2>
        <ul className="idx">{byTrack('stack').map((l) => <li key={l.id}><Link href={lessonUrl(l)}><span className="i-n">MODULE {String(l.module).padStart(2, '0')}</span><b>{l.title}</b><span className="s2">{l.summary}</span></Link></li>)}</ul>
      </div>
    </main>
  );
}
