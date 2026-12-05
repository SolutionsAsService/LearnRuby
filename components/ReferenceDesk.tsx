'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { reference, lessonById, lessonUrl } from '../lib/data';
import { b64 } from './Diagram';

export function ReferenceDesk() {
  const [q, setQ] = useState(''); const [g, setG] = useState('All');
  const groups = useMemo(() => ['All', ...Array.from(new Set(reference.map((r) => r.group)))], []);
  const f = useMemo(() => { const t = q.toLowerCase().split(/\s+/).filter(Boolean); return reference.filter((r) => (g === 'All' || r.group === g) && t.every((w) => `${r.name} ${r.signature} ${r.summary} ${r.note ?? ''} ${r.group}`.toLowerCase().includes(w))); }, [q, g]);
  return (
    <div>
      <label htmlFor="rq" className="tag muted">Search the reference ({reference.length} entries)</label>
      <input id="rq" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. each_slice, tally, migrate" style={{ margin: '6px 0 12px' }} />
      <ul className="chips" role="group" aria-label="Group">{groups.map((x) => <li key={x}><button type="button" aria-pressed={g === x} onClick={() => setG(x)} style={{ minHeight: 44, padding: '0 12px', border: `1px solid ${g === x ? 'var(--ruby)' : 'var(--line)'}`, background: g === x ? 'color-mix(in srgb,var(--ruby) 22%,transparent)' : 'var(--card)', color: 'var(--fg)', font: '500 13px JetBrains Mono', cursor: 'pointer' }}>{x}</button></li>)}</ul>
      <p className="muted mono" style={{ fontSize: 13 }} role="status">{f.length} shown</p>
      <div className="rd-grid">
        {f.map((r) => { const l = r.see ? lessonById(r.see) : undefined; return (
          <article key={r.id} id={r.id} className="rd">
            <span className="tag" style={{ color: 'var(--ruby-ink)' }}>{r.group}</span>
            <h3>{r.name}</h3><p className="sig">{r.signature}</p>
            <p style={{ margin: 0, fontSize: 15 }}>{r.summary}</p>
            <pre>{r.example}</pre>
            {r.output !== undefined && <pre className="o">{'=> '}{r.output}</pre>}
            {r.run === false && <span className="muted mono" style={{ fontSize: 12 }}>Not run here (needs a shell, an app or a gem).</span>}
            {r.note && <p className="muted" style={{ margin: 0, fontSize: 15 }}>{r.note}</p>}
            <p style={{ margin: 0, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <a href={r.doc} rel="noopener" target="_blank" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>Official docs ↗</a>
              {l && <Link href={lessonUrl(l)} style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>Lesson: {l.title}</Link>}
              {r.run && <Link href={`/playground/#c=${b64(r.example)}`} style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>Try it</Link>}
            </p>
          </article>); })}
      </div>
      {f.length === 0 && <p>Nothing matches. Try a shorter term.</p>}
    </div>
  );
}
