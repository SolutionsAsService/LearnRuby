'use client';
import { toggleMilestone, useProgress } from '../lib/progress';
export function MilestoneList({ pid, title, items }: { pid: string; title: string; items: { title: string; work: string; done_when: string }[] }) {
  const p = useProgress(); const done = items.filter((_, i) => p.ms.includes(`${pid}:${i}`)).length;
  return (
    <div>
      <p className="mono" role="status" style={{ fontSize: 15 }}>Completion status: <b>{done} of {items.length}</b> milestones{done === items.length ? ' · complete' : done ? ' · in progress' : ' · not started'}</p>
      <ol style={{ paddingLeft: 0, listStyle: 'none', display: 'grid', gap: 10 }}>
        {items.map((m, i) => { const k = `${pid}:${i}`; const on = p.ms.includes(k); return (
          <li key={k} style={{ border: '1px solid var(--line)', background: 'var(--card)', padding: 14, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 12 }}>
            <button type="button" aria-pressed={on} aria-label={`Milestone ${i + 1}: ${m.title}, ${on ? 'done' : 'not done'}`} onClick={() => toggleMilestone(k, `Project ${title}, milestone ${i + 1}: ${m.title}`)} style={{ minWidth: 44, minHeight: 44, border: '2px solid var(--ruby)', background: on ? 'var(--ruby)' : 'transparent', color: 'var(--on-ruby)', font: '700 18px JetBrains Mono', cursor: 'pointer' }}>{on ? '✓' : ''}</button>
            <div><b>M{i + 1} · {m.title}</b><p style={{ margin: '4px 0' }}>{m.work}</p><p className="muted" style={{ margin: 0, fontSize: 15 }}><b>Done when:</b> {m.done_when}</p></div>
          </li>); })}
      </ol>
    </div>
  );
}
