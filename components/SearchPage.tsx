'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
type E = { t: string; u: string; k: string; x: string };
export function SearchPage() {
  const [idx, setIdx] = useState<E[] | null>(null); const [q, setQ] = useState('');
  useEffect(() => { fetch('/search-index.json').then((r) => r.json()).then(setIdx).catch(() => setIdx([])); const h = new URLSearchParams(location.search).get('q'); if (h) setQ(h); }, []);
  const res = useMemo(() => {
    if (!idx || !q.trim()) return [];
    const ws = q.toLowerCase().split(/\s+/).filter(Boolean);
    return idx.map((e) => { const t = e.t.toLowerCase(), x = e.x.toLowerCase(); let s = 0; for (const w of ws) { if (t.includes(w)) s += 10 + (t.startsWith(w) ? 5 : 0); else if (x.includes(w)) s += 2; else return { e, s: -1 }; } return { e, s }; }).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 40);
  }, [idx, q]);
  return (
    <div>
      <label htmlFor="sq" className="tag muted">Search lessons, reference, concepts, exercises, projects and diagrams</label>
      <input id="sq" type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. method_missing, N+1, mutex" style={{ margin: '6px 0 16px' }} />
      <p className="muted mono" role="status" style={{ fontSize: 13 }}>{idx === null ? 'Loading the index…' : q.trim() ? `${res.length} results` : `${idx.length} entries indexed in this browser`}</p>
      <ul className="idx">{res.map(({ e }) => <li key={e.u + e.t}><Link href={e.u}><span className="i-n">{e.k}</span><b style={{ fontSize: 18 }}>{e.t}</b><span className="s2">{e.x.slice(0, 140)}…</span></Link></li>)}</ul>
    </div>
  );
}
