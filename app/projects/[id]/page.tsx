import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '../../../components/Sections';
import { ProjectArt } from '../../../components/ProjectArt';
import { Diff } from '../../../components/ProjectCard';
import { MilestoneList } from '../../../components/MilestoneList';
import { projects, lessonById, lessonUrl, moduleOf } from '../../../lib/data';
export const dynamicParams = false;
export function generateStaticParams() { return projects.map((p) => ({ id: p.id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const p = projects.find((x) => x.id === id); return p ? { title: p.title, description: p.summary } : {}; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const p = projects.find((x) => x.id === id); if (!p) notFound();
  const m = Math.min(8, Math.max(1, ...p.modules.slice(-1)));
  return (
    <main style={{ ['--m' as string]: `var(--m${m})` }}>
      <PageHead kicker={p.kind === 'gallery' ? 'Engineering project' : `Project Foundry · level ${p.level}`} title={p.title}>{p.summary}</PageHead>
      <div className="wrap" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 28, marginTop: 12 }}>
        <dl className="kv"><dt>Difficulty</dt><dd><Diff n={p.difficulty} /></dd><dt>Estimated time</dt><dd>about {p.hours} hours</dd><dt>Modules</dt><dd>{p.modules.map((n) => <Link key={n} href={`/curriculum/${moduleOf(n)?.id}/`} style={{ marginRight: 14, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>{String(n).padStart(2, '0')} {moduleOf(n)?.title}</Link>)}</dd>
          <dt>Required knowledge</dt><dd>{p.requires.length ? p.requires.map((r) => { const l = lessonById(r); return l ? <Link key={r} href={lessonUrl(l)} style={{ marginRight: 14, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>{l.title}</Link> : <span key={r} style={{ marginRight: 14, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>{r}</span>; }) : 'None beyond the basics'}</dd></dl>
        <section><h2 className="tag muted">Learning objectives</h2><ul>{p.objectives.map((o) => <li key={o}>{o}</li>)}</ul></section>
        <section><h2 className="tag muted" style={{ marginBottom: 8 }}>Architecture overview</h2>
          <div style={{ border: '1px solid var(--line)', background: '#0C0C0C' }}><ProjectArt p={p} height={260} /></div>
          <ol style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', display: 'grid', gap: 6 }}>{p.architecture.map((l, i) => <li key={l.layer} style={{ display: 'grid', gridTemplateColumns: '48px 1fr', gap: 10, borderLeft: '4px solid var(--m)', paddingLeft: 10 }}><b className="mono">L{i + 1}</b><span><b>{l.layer}</b> — {l.parts.join(' · ')}</span></li>)}</ol></section>
        <section><h2 className="tag muted">Requirements</h2><ul>{p.requirements.map((r) => <li key={r}>{r}</li>)}</ul></section>
        <section><h2 className="tag muted" style={{ marginBottom: 8 }}>Milestones</h2><MilestoneList pid={p.id} title={p.title} items={p.milestones} /></section>
        <section className="body"><h2 className="tag muted">Implementation guidance</h2><div style={{ maxWidth: 760 }} dangerouslySetInnerHTML={{ __html: p.guidanceHtml }} /></section>
        <section className="body"><h2 className="tag muted">The tests that define done</h2><p className="muted" style={{ fontSize: 15 }}>A skeleton: you create the files and helpers it assumes. It is not run by this site.</p><figure className="code static" style={{ margin: 0 }}><figcaption><span className="lang">ruby · not run here</span></figcaption><div dangerouslySetInnerHTML={{ __html: p.testsHtml }} /></figure></section>
        <section><h2 className="tag muted">Completion criteria</h2><ul>{p.completion.map((c) => <li key={c}>{c}</li>)}</ul></section>
        <p><Link className="btn ghost" href="/projects/">← All projects</Link></p>
      </div>
    </main>
  );
}
