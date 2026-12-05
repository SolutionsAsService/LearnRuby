import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '../../../components/Sections';
import { modules, projects, lessonByKey, lessonUrl, type Track } from '../../../lib/data';
import { ProjectCard } from '../../../components/ProjectCard';
export const dynamicParams = false;
export function generateStaticParams() { return modules.map((m) => ({ id: m.id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const m = modules.find((x) => x.id === id); return m ? { title: `Module ${m.n}: ${m.title}`, description: m.summary } : {}; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const m = modules.find((x) => x.id === id); if (!m) notFound();
  const prev = modules[m.n - 2], next = modules[m.n];
  const ps = projects.filter((p) => m.projects.includes(p.id));
  return (
    <main style={{ ['--m' as string]: `var(--m${m.n})` }}>
      <PageHead kicker={`Module ${String(m.n).padStart(2, '0')} · ${m.hours} hours`} title={m.title}>{m.summary}</PageHead>
      <div className="wrap">
        <p style={{ borderLeft: '4px solid var(--m)', paddingLeft: 14, maxWidth: '64ch' }}><b>After this module:</b> {m.outcome}</p>
        <h2 className="tag muted" style={{ margin: '32px 0 10px' }}>Topics</h2>
        <ol className="idx" style={{ listStyle: 'none' }}>
          {m.topics.map((t, i) => { const l = t.lesson && t.track ? lessonByKey(t.track as Track, t.lesson) : undefined; return (
            <li key={t.name}>{l ? <Link href={lessonUrl(l)}><span className="i-n">{String(i + 1).padStart(2, '0')} · lesson</span><b style={{ fontSize: 18 }}>{t.name}</b><span className="s2">{l.title}</span></Link>
              : <div style={{ padding: '14px 16px', border: '1px dashed var(--line)', borderTop: '4px solid var(--line)', height: '100%' }}><span className="i-n muted">{String(i + 1).padStart(2, '0')} · outline only</span><br /><b style={{ fontSize: 18 }}>{t.name}</b><br /><span className="s2 muted">No written lesson yet.</span></div>}</li>); })}
        </ol>
        {ps.length > 0 && (<><h2 className="tag muted" style={{ margin: '32px 0 10px' }}>Projects that need this module</h2><div className="pgrid">{ps.map((p) => <ProjectCard key={p.id} p={p} />)}</div></>)}
        <nav className="pn" aria-label="Modules">{prev ? <Link href={`/curriculum/${prev.id}/`}>← Module {prev.n}<b>{prev.title}</b></Link> : <span />}{next ? <Link href={`/curriculum/${next.id}/`} style={{ marginLeft: 'auto', textAlign: 'right' }}>Module {next.n} →<b>{next.title}</b></Link> : <span />}</nav>
      </div>
    </main>
  );
}
