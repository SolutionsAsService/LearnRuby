'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { toggleDone, useProgress } from '../lib/progress';
import { b64 } from './Diagram';

/** Event delegation for the static code figures (copy, open in playground), and a reading-progress bar. */
export function BodyEnhancer() {
  const [w, setW] = useState(0);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest('button[data-act]') as HTMLButtonElement | null; if (!b) return;
      const fig = b.closest('figure.code') as HTMLElement | null; if (!fig) return;
      const code = decodeURIComponent(escape(atob(fig.dataset.b64 || '')));
      if (b.dataset.act === 'copy') { navigator.clipboard?.writeText(code).then(() => { b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1500); }); }
      if (b.dataset.act === 'play') { window.location.href = `/playground/#c=${b64(code)}`; }
    };
    const onScroll = () => { const h = document.documentElement; const max = h.scrollHeight - h.clientHeight; setW(max > 0 ? (h.scrollTop / max) * 100 : 0); };
    document.addEventListener('click', onClick); window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    return () => { document.removeEventListener('click', onClick); window.removeEventListener('scroll', onScroll); };
  }, []);
  return <div className="progress-bar" role="progressbar" aria-label="Reading progress" aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100} style={{ width: `${w}%` }} />;
}
export function DoneButton({ k, title }: { k: string; title: string }) {
  const p = useProgress(); const on = p.done.includes(k);
  return <button type="button" className={`btn small ${on ? '' : 'ghost'}`} aria-pressed={on} onClick={() => toggleDone(k, title)}>{on ? '✓ Finished' : 'Mark as finished'}</button>;
}
export function TrackNav({ items, current, base }: { items: { id: string; title: string; track: string }[]; current: string; base: string }) {
  const [q, setQ] = useState(''); const p = useProgress();
  const f = items.filter((i) => i.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <nav className="side-nav" aria-label="Lessons in this track">
      <label className="tag muted" htmlFor="tq">Filter lessons</label>
      <input id="tq" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. blocks" style={{ minHeight: 44, margin: '6px 0' }} />
      {f.map((i) => <Link key={i.id} href={`${base}${i.id}/`} aria-current={i.id === current ? 'page' : undefined} className={p.done.includes(`${i.track}/${i.id}`) ? 'done' : undefined}>{i.title}</Link>)}
      {f.length === 0 && <p className="muted">No lesson matches.</p>}
    </nav>
  );
}
