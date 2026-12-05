'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide, type SimulationNodeDatum } from 'd3-force';
import { graph, lessonById, lessonUrl } from '../lib/data';
import { b64 } from './Diagram';

const G: Record<string, { hue: string; name: string; shape: string }> = {
  'object-model': { hue: 'var(--m1)', name: 'Object model', shape: 'circle' }, language: { hue: 'var(--m3)', name: 'Language', shape: 'square' },
  runtime: { hue: 'var(--m5)', name: 'Runtime', shape: 'diamond' }, rails: { hue: 'var(--m7)', name: 'Rails', shape: 'hex' }, tooling: { hue: 'var(--m2)', name: 'Tooling', shape: 'tri' },
};
const Shape = ({ s, r, fill, ...p }: { s: string; r: number; fill: string } & React.SVGProps<SVGElement>) => {
  const c = { className: 'shape', fill, stroke: '#111', strokeWidth: 1.5 } as const;
  if (s === 'square') return <rect x={-r} y={-r} width={2 * r} height={2 * r} {...c} />;
  if (s === 'diamond') return <polygon points={`0,${-r * 1.25} ${r * 1.25},0 0,${r * 1.25} ${-r * 1.25},0`} {...c} />;
  if (s === 'hex') return <polygon points={[0, 1, 2, 3, 4, 5].map((i) => `${(r * 1.15 * Math.cos((i * Math.PI) / 3)).toFixed(1)},${(r * 1.15 * Math.sin((i * Math.PI) / 3)).toFixed(1)}`).join(' ')} {...c} />;
  if (s === 'tri') return <polygon points={`0,${-r * 1.3} ${r * 1.2},${r} ${-r * 1.2},${r}`} {...c} />;
  return <circle r={r} {...c} />;
};
type N = SimulationNodeDatum & { id: string };
const SPINE = ['classes', 'objects', 'methods', 'modules', 'mixins', 'metaprogramming'];

export function GraphExplorer() {
  const [focus, setFocus] = useState('classes'); const [all, setAll] = useState(false); const [q, setQ] = useState(''); const [cw, setCw] = useState(340); const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setCw(Math.round(el.clientWidth))); ro.observe(el); setCw(Math.round(el.clientWidth)); return () => ro.disconnect(); }, []);
  const compact = cw < 560;
  useEffect(() => { const h = decodeURIComponent(location.hash.slice(1)); if (graph.nodes.some((n) => n.id === h)) setFocus(h); }, []);
  const node = graph.nodes.find((n) => n.id === focus)!;
  const nb = useMemo(() => { const s = new Set<string>([focus]); graph.edges.forEach((e) => { if (e.source === focus) s.add(e.target); if (e.target === focus) s.add(e.source); }); if (focus === 'classes') SPINE.forEach((x) => s.add(x)); return s; }, [focus]);
  const vis = useMemo(() => (all ? graph.nodes.map((n) => n.id) : [focus, ...[...nb].filter((x) => x !== focus)].slice(0, compact ? 8 : 14)), [all, nb, compact, focus]);
  const W = Math.max(300, cw), H = compact ? (all ? 900 : 560) : all ? 620 : 460;
  const pos = useMemo(() => {
    const ns: N[] = vis.map((id, i) => ({ id, x: W / 2 + Math.cos(i) * 120, y: H / 2 + Math.sin(i) * 120 }));
    const es = graph.edges.filter((e) => vis.includes(e.source) && vis.includes(e.target)).map((e) => ({ source: e.source, target: e.target }));
    const sim = forceSimulation(ns).force('l', forceLink<N, { source: string; target: string }>(es).id((d) => d.id).distance(all ? 80 : 130)).force('c', forceManyBody().strength(all ? -420 : -700)).force('m', forceCenter(W / 2, H / 2)).force('k', forceCollide(compact ? 46 : all ? 38 : 50)).stop();
    for (let i = 0; i < 300; i++) sim.tick();
    const m = new Map<string, [number, number]>(); ns.forEach((n) => m.set(n.id, [Math.max(50, Math.min(W - 50, n.x!)), Math.max(30, Math.min(H - 36, n.y!))])); return m;
  }, [vis, all, W, H]);
  const edges = graph.edges.filter((e) => pos.has(e.source) && pos.has(e.target));
  const hits = q ? graph.nodes.filter((n) => `${n.label} ${n.summary}`.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : [];
  const lesson = node.lesson ? lessonById(node.lesson) : undefined;
  const near = graph.edges.filter((e) => e.source === focus || e.target === focus);
  return (
    <div className="gx">
      <div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <button className="btn small ghost" aria-pressed={all} onClick={() => setAll(!all)}>{all ? 'Show only the neighbourhood' : `Show all ${graph.nodes.length} concepts`}</button>
          <ul className="chips" aria-label="Legend">{Object.entries(G).map(([k, v]) => <li key={k}><span style={{ minHeight: 32 }}><svg width="16" height="16" viewBox="-10 -10 20 20" aria-hidden="true" style={{ marginRight: 6 }}><Shape s={v.shape} r={7} fill={v.hue} /></svg>{v.name}</span></li>)}</ul>
        </div>
        <div className="cv" ref={box}>
          <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Concept graph">
            <defs><marker id="gar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#9A9A9A" /></marker></defs>
            {edges.map((e, i) => { const a = pos.get(e.source)!, b = pos.get(e.target)!; const hot = e.source === focus || e.target === focus; const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1; return (<g key={i}><line x1={a[0] + (dx / d) * 18} y1={a[1] + (dy / d) * 18} x2={b[0] - (dx / d) * 22} y2={b[1] - (dy / d) * 22} stroke={hot ? 'var(--ruby)' : '#555'} strokeWidth={hot ? 2 : 1} markerEnd="url(#gar)" />{hot && !all && !compact && <text x={(a[0] + b[0]) / 2} y={(a[1] + b[1]) / 2 - 4} textAnchor="middle" fontSize="13" fill="#C9C9C9" fontFamily="JetBrains Mono" stroke="#0C0C0C" strokeWidth="3" paintOrder="stroke">{e.label}</text>}</g>); })}
            {vis.map((id) => { const n = graph.nodes.find((x) => x.id === id)!; const p = pos.get(id)!; const on = id === focus; return (
              <g key={id} className="nbtn" transform={`translate(${p[0]} ${p[1]})`} tabIndex={0} role="button" aria-label={`${n.label}, ${G[n.group]?.name}`} aria-pressed={on} onClick={() => setFocus(id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setFocus(id))}>
                <circle r="24" fill="transparent" />
                <Shape s={G[n.group].shape} r={on ? 16 : 12} fill={G[n.group].hue} />
                {on && <circle r="24" fill="none" stroke="var(--ruby)" strokeWidth="2.5" strokeDasharray="4 3" />}
                <text y={on ? 40 : 30} textAnchor="middle" fontSize={all ? 13 : 14} fontWeight={on ? 800 : 500} fill="#F1EBDD" fontFamily="JetBrains Mono" stroke="#0C0C0C" strokeWidth="3" paintOrder="stroke">{n.label}</text>
              </g>); })}
          </svg>
        </div>
        <p className="muted mono" style={{ fontSize: 13 }}>Arrows read left to right in the label: <b>classes → instantiates → objects</b>. Shape and colour both mark the group.</p>
      </div>
      <aside className="panel" aria-live="polite">
        <label htmlFor="gq" className="tag muted">Find a concept</label>
        <input id="gq" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. closure" style={{ margin: '6px 0' }} />
        {hits.length > 0 && <ul className="chips">{hits.map((h) => <li key={h.id}><button type="button" onClick={() => { setFocus(h.id); setQ(''); }} style={{ minHeight: 44, padding: '0 10px', background: 'var(--card)', color: 'var(--fg)', border: '1px solid var(--line)', font: '500 13px JetBrains Mono', cursor: 'pointer' }}>{h.label}</button></li>)}</ul>}
        <span className="tag" style={{ color: 'var(--ruby-ink)', display: 'block', marginTop: 12 }}>{G[node.group].name}</span>
        <h2 style={{ fontSize: 28, margin: '4px 0 8px' }}>{node.label}</h2>
        <p style={{ margin: '0 0 10px' }}>{node.summary}</p>
        {node.example && (<><pre className="term" style={{ minHeight: 0, background: '#1B1B1B' }}>{node.example}</pre>{node.output !== undefined && <pre className="term" style={{ minHeight: 0 }}><span className="p">=&gt; </span>{node.output}</pre>}<p className="muted mono" style={{ fontSize: 12, margin: '4px 0' }}>Recorded from a real Ruby run.</p></>)}
        {node.application && <p><b>In production:</b> {node.application}</p>}
        <h3 className="tag muted" style={{ margin: '12px 0 4px' }}>Related concepts</h3>
        <ul className="chips">{near.map((e, i) => { const o = e.source === focus ? e.target : e.source; const on = graph.nodes.find((n) => n.id === o)!; return <li key={i}><button type="button" onClick={() => setFocus(o)} style={{ minHeight: 44, padding: '0 10px', background: 'var(--card)', color: 'var(--fg)', border: '1px solid var(--line)', font: '500 13px JetBrains Mono', cursor: 'pointer' }}>{e.source === focus ? `${e.label} → ` : `← ${e.label} `}{on.label}</button></li>; })}</ul>
        <p style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
          {lesson && <Link className="btn small" href={lessonUrl(lesson)}>Read the lesson</Link>}
          {node.example && <Link className="btn small ghost" href={`/playground/#c=${b64(node.example)}`}>Edit in playground</Link>}
        </p>
      </aside>
    </div>
  );
}
