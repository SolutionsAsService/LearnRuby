'use client';
import { useState } from 'react';
import { addNote, removeLog, resetProgress, useProgress } from '../lib/progress';
import { lessons, exercises, projects } from '../lib/data';
const KIND: Record<string, string> = { lesson: 'LESSON', challenge: 'CHALLENGE', project: 'PROJECT', discovery: 'DISCOVERY' };
export function BuildLog() {
  const p = useProgress(); const [t, setT] = useState('');
  const stats = [[p.done.length, lessons.length, 'lessons finished'], [p.ex.length, exercises.length, 'challenges passed'], [p.ms.length, projects.reduce((a, x) => a + x.milestones.length, 0), 'project milestones']];
  const rows = [...p.log].sort((a, b) => b.t - a.t);
  return (
    <div>
      <ul className="idx" style={{ marginBottom: 24 }}>{stats.map(([a, b, l]) => <li key={String(l)}><div style={{ padding: 14, border: '1px solid var(--line)', background: 'var(--card)' }}><b style={{ fontSize: 44 }}>{a}</b><span className="muted"> / {b}</span><br /><span className="mono muted" style={{ fontSize: 13 }}>{l}</span></div></li>)}</ul>
      <form onSubmit={(e) => { e.preventDefault(); if (t.trim()) { addNote(t.trim()); setT(''); } }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label htmlFor="n" className="tag muted" style={{ width: '100%' }}>Record a technical discovery</label>
        <input id="n" value={t} onChange={(e) => setT(e.target.value)} placeholder="e.g. Hash.new(0) is not the same as Hash.new { |h,k| h[k] = 0 }" style={{ flex: 1, minWidth: 220, background: 'var(--card)', color: 'var(--fg)', font: '500 16px JetBrains Mono', border: '1.5px solid var(--line)', minHeight: 48, padding: '0 14px' }} />
        <button className="btn" type="submit">Add</button>
      </form>
      <h2 className="tag muted" style={{ margin: '28px 0 6px' }}>Journal</h2>
      {rows.length === 0 && <p className="muted">Nothing yet. Finish a lesson, pass a challenge or tick a project milestone and it lands here.</p>}
      {rows.map((r) => (<div key={r.t} className="logrow"><span className="tag" style={{ color: 'var(--ruby-ink)' }}>{KIND[r.kind] ?? r.kind}</span><span><span className="mono muted" style={{ fontSize: 12 }}>{new Date(r.t).toISOString().slice(0, 10)}</span><br />{r.text}</span><button type="button" onClick={() => removeLog(r.t)} aria-label="Delete entry" style={{ minWidth: 44, minHeight: 44, background: 'transparent', color: 'var(--muted)', border: '1px solid var(--line)', cursor: 'pointer' }}>×</button></div>))}
      <p style={{ marginTop: 28 }}><button type="button" className="btn small ghost" onClick={() => { if (confirm('Erase all progress and the journal on this device?')) resetProgress(); }}>Reset everything on this device</button></p>
      <p className="muted mono" style={{ fontSize: 13 }}>Stored in this browser only (localStorage). It is not sent anywhere and does not follow you to another device.</p>
    </div>
  );
}
