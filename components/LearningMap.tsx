'use client';
import Link from 'next/link';
import { useProgress } from '../lib/progress';
import type { Module } from '../lib/data';

// The seven destinations of the brief, in order, and the curriculum module each one opens.
const JOURNEY: { name: string; module: number }[] = [
  { name: 'Ruby Foundations', module: 1 }, { name: 'Object-Oriented Ruby', module: 2 }, { name: 'Advanced Ruby', module: 3 },
  { name: 'Ruby on Rails', module: 5 }, { name: 'Backend Engineering', module: 6 }, { name: 'Distributed Systems', module: 7 }, { name: 'Production Engineering', module: 8 },
];
export function LearningMap({ modules }: { modules: Module[] }) {
  const prog = useProgress();
  const frac = (m: Module) => { const keys = m.topics.filter((t) => t.lesson && t.track).map((t) => `${t.track}/${t.lesson}`); const uniq = [...new Set(keys)]; return uniq.length ? uniq.filter((k) => prog.done.includes(k)).length / uniq.length : 0; };
  const fr = JOURNEY.map((j) => frac(modules.find((m) => m.n === j.module)!));
  const cur = fr.findIndex((f) => f < 1);
  const node = (j: { name: string; module: number }, i: number | null) => {
    const m = modules.find((x) => x.n === j.module)!; const f = i === null ? frac(m) : fr[i];
    const state = f >= 1 ? 'done' : i === null ? (f > 0 ? 'current' : '') : i === cur ? 'current' : i > cur ? 'locked' : '';
    const word = f >= 1 ? 'Complete' : i === cur ? (f > 0 ? 'In progress' : 'Start here') : i === null ? 'Side route' : 'Not started';
    const lessonsHere = new Set(m.topics.filter((t) => t.lesson).map((t) => t.lesson)).size;
    return (
      <Link href={`/curriculum/${m.id}/`} className={`node ${state}`} style={{ ['--m' as string]: `var(--m${m.n})` }}>
        <span className="nn">{String(m.n).padStart(2, '0')}</span>
        <span className="nt">{j.name}</span>
        <span className="ns">{m.title} · {m.hours} h</span>
        <span className="bar" aria-hidden="true"><i style={{ width: `${Math.round(f * 100)}%` }} /></span>
        <span className="st">{f >= 1 ? '◆ ' : i === cur ? '▸ ' : '◇ '}{word} · {Math.round(f * 100)}%</span>
        <span className="tip">{m.outcome} {lessonsHere ? `${lessonsHere} lessons written.` : 'Outline only so far.'}</span>
      </Link>
    );
  };
  const tooling = modules.find((m) => m.n === 4);
  return (
    <>
      <ol className="route" aria-label="Learning route, seven destinations">{JOURNEY.map((j, i) => <li key={j.name}>{node(j, i)}</li>)}</ol>
      {tooling && <div className="side">{node({ name: 'Ruby Tooling (side route)', module: 4 }, null)}</div>}
      <p className="muted mono" style={{ fontSize: 13, marginTop: 12 }}>Progress is read from lessons you mark finished on this device. Nothing is sent anywhere.</p>
    </>
  );
}
