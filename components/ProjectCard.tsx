import Link from 'next/link';
import type { Project } from '../lib/data';
import { ProjectArt } from './ProjectArt';

export function Diff({ n }: { n: number }) {
  return <span className="diff" role="img" aria-label={`Difficulty ${n} of 5`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? 'on' : ''} />)}</span>;
}
export function ProjectCard({ p }: { p: Project }) {
  return (
    <Link href={`/projects/${p.id}/`} className="pcard" style={{ ['--m' as string]: `var(--m${Math.min(8, Math.max(...p.modules.slice(-1), 1))})` }}>
      <ProjectArt p={p} />
      <div className="body">
        <span className="tag" style={{ color: 'var(--ruby-ink)' }}>{p.kind === 'gallery' ? 'Engineering project' : `Level ${p.level}`}</span>
        <h3>{p.title}</h3>
        <p className="muted" style={{ margin: 0, fontSize: 15 }}>{p.summary}</p>
        <div className="meta2"><span>Difficulty <Diff n={p.difficulty} /></span><span>~{p.hours} h</span><span>Needs {p.requires.length ? p.requires.slice(0, 3).join(', ') : 'nothing yet'}</span></div>
      </div>
    </Link>
  );
}
