import Link from 'next/link';
import { PageHead } from '../../components/Sections';
import { LearningMap } from '../../components/LearningMap';
import { modules, lessons } from '../../lib/data';
export const metadata = { title: 'Curriculum', description: 'Eight modules from Ruby installation to Ruby in a Next.js and Node.js stack, with an honest count of what is written.' };
export default function Page() {
  const hours = modules.reduce((a, m) => a + m.hours, 0);
  const topics = modules.reduce((a, m) => a + m.topics.length, 0);
  const covered = modules.reduce((a, m) => a + m.topics.filter((t) => t.lesson).length, 0);
  const distinct = new Set(modules.flatMap((m) => m.topics.map((t) => t.lesson).filter(Boolean))).size;
  return (
    <main>
      <PageHead kicker="Curriculum" title="Eight modules, one route">{hours} hours for an experienced developer · {topics} topics · {covered} of them are covered by {distinct} written lessons today; the rest are outlines marked as such.</PageHead>
      <div className="wrap" style={{ marginTop: 16 }}><LearningMap modules={modules} /></div>
      <div className="wrap" style={{ marginTop: 40 }}>
        <ul className="idx">{modules.map((m) => { const c = m.topics.filter((t) => t.lesson).length; return (
          <li key={m.n} style={{ ['--m' as string]: `var(--m${m.n})` }}><Link href={`/curriculum/${m.id}/`} id={`m${m.n}`}><span className="i-n">MODULE {String(m.n).padStart(2, '0')} · {m.hours} h</span><b>{m.title}</b><span className="s2">{m.summary}</span><span className="i-n">{c} of {m.topics.length} topics have a lesson</span></Link></li>); })}</ul>
        <p className="muted mono" style={{ marginTop: 24, fontSize: 13 }}>{lessons.length} lessons are written: {lessons.filter((l) => l.track === 'handbook').length} Handbook, {lessons.filter((l) => l.track === 'rails').length} Rails Foundry, {lessons.filter((l) => l.track === 'stack').length} stack.</p>
      </div>
    </main>
  );
}
