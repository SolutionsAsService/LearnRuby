'use client';
import { useState, useMemo } from 'react';
import Link from 'next/link';
import type { DNode, DEdge } from '../lib/data';
import { lessonById, lessonUrl } from '../lib/data';

const KIND: Record<string, { stroke: string; fill: string; dash?: string; word: string }> = {
  process: { stroke: 'var(--fg)', fill: '#1E1E1E', word: 'process' },
  store: { stroke: 'var(--m2)', fill: '#26220F', word: 'store' },
  actor: { stroke: 'var(--m3)', fill: '#0F2218', word: 'actor' },
  external: { stroke: 'var(--m4)', fill: '#0B2125', dash: '6 4', word: 'external' },
  boundary: { stroke: 'var(--m8)', fill: 'none', dash: '3 6', word: 'boundary' },
};
const wrap = (s: string, max: number) => {
  const words = s.split(' '); const lines: string[] = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur); return lines.slice(0, 3);
};
const clip = (a: DNode, b: DNode) => {
  const cx = a.x + a.w / 2, cy = a.y + a.h / 2, tx = b.x + b.w / 2, ty = b.y + b.h / 2;
  const dx = tx - cx, dy = ty - cy; if (!dx && !dy) return [cx, cy] as const;
  const s = Math.min(dx ? (a.w / 2) / Math.abs(dx) : Infinity, dy ? (a.h / 2) / Math.abs(dy) : Infinity);
  return [cx + dx * s, cy + dy * s] as const;
};
export const b64 = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function Diagram({ id, nodes, edges, viewBox, notes, initial }: { id: string; nodes: DNode[]; edges: DEdge[]; viewBox: number[]; notes?: string[]; initial?: string }) {
  const [sel, setSel] = useState<string>(initial ?? nodes.find((n) => n.kind !== 'boundary')?.id ?? nodes[0].id);
  const by = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes]);
  const cur = by[sel];
  const touching = new Set(edges.filter((e) => e.from === sel || e.to === sel).flatMap((e) => [e.from, e.to]));
  const lesson = cur?.lesson ? lessonById(cur.lesson) : undefined;
  const [vx, vy, vw, vh] = viewBox;
  return (
    <div className="dg">
      <div>
        <p className="hint-scroll">Scroll the diagram sideways, or choose a component from the list below it.</p>
        <div className="box">
          <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} role="group" aria-label="Interactive architecture diagram">
            <defs><marker id={`ar-${id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#D9D3C4" /></marker></defs>
            {nodes.filter((n) => n.kind === 'boundary').map((n) => (
              <g key={n.id} className="nd" tabIndex={0} role="button" aria-label={n.label} aria-pressed={sel === n.id} onClick={() => setSel(n.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSel(n.id))}>
                <rect x={n.x} y={n.y} width={n.w} height={n.h} rx="2" fill="none" stroke={sel === n.id ? 'var(--ruby)' : KIND.boundary.stroke} strokeWidth={sel === n.id ? 2.5 : 1.5} strokeDasharray={KIND.boundary.dash} />
                <text x={n.x + 12} y={n.y + 22} fill="#D6E4EA" fontSize="14.5" fontFamily="JetBrains Mono" letterSpacing=".06em">{n.label.toUpperCase()}</text>
              </g>
            ))}
            {edges.map((e, i) => {
              const a = by[e.from], b = by[e.to]; if (!a || !b) return null;
              const [x1, y1] = clip(a, b), [x2, y2] = clip(b, a);
              const hot = e.from === sel || e.to === sel;
              return (
                <g key={i} opacity={hot || touching.size === 0 ? 1 : 0.55}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={hot ? 'var(--ruby)' : '#D9D3C4'} strokeWidth={hot ? 2.5 : 1.5} strokeDasharray={e.dashed ? '6 5' : undefined} markerEnd={`url(#ar-${id})`} />
                  {e.label && (hot || Math.hypot(x2 - x1, y2 - y1) > e.label.length * 8.8 + 16) && (<g><rect x={(x1 + x2) / 2 - e.label.length * 4.2 - 4} y={(y1 + y2) / 2 - 11} width={e.label.length * 8.4 + 8} height="20" fill="#0C0C0C" /><text x={(x1 + x2) / 2} y={(y1 + y2) / 2 + 4} textAnchor="middle" fill="#C9C9C9" fontSize="14.5" fontFamily="JetBrains Mono">{e.label}</text></g>)}
                </g>
              );
            })}
            {nodes.filter((n) => n.kind !== 'boundary').map((n) => {
              const k = KIND[n.kind] ?? KIND.process; const on = sel === n.id;
              const lines = wrap(n.label, Math.max(8, Math.floor(n.w / 9.4)));
              const lh = 19; const total = lines.length * lh + (n.sub ? 17 : 0);
              const y0 = n.y + n.h / 2 - total / 2 + 14;
              return (
                <g key={n.id} className="nd" tabIndex={0} role="button" aria-label={`${n.label}${n.sub ? ', ' + n.sub : ''}`} aria-pressed={on} onClick={() => setSel(n.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSel(n.id))}>
                  <rect x={n.x} y={n.y} width={n.w} height={n.h} rx="3" fill={on ? '#3A1119' : k.fill} stroke={on ? 'var(--ruby)' : k.stroke} strokeWidth={on ? 3 : 1.75} strokeDasharray={k.dash} />
                  {n.kind === 'store' && <line x1={n.x} y1={n.y + 9} x2={n.x + n.w} y2={n.y + 9} stroke={k.stroke} strokeWidth="1" />}
                  {lines.map((l, i) => <text key={i} x={n.x + n.w / 2} y={y0 + i * lh} textAnchor="middle" fill="#F1EBDD" fontSize="16" fontWeight="700" fontFamily="Inter Tight Variable, sans-serif">{l}</text>)}
                  {n.sub && <text x={n.x + n.w / 2} y={y0 + lines.length * lh} textAnchor="middle" fill="#C9C9C9" fontSize="14.5" fontFamily="JetBrains Mono">{n.sub}</text>}
                </g>
              );
            })}
          </svg>
        </div>
        <ul className="nodes" aria-label="Components">
          {nodes.map((n) => <li key={n.id}><button aria-pressed={sel === n.id} onClick={() => setSel(n.id)}>{n.label}</button></li>)}
        </ul>
        {notes && notes.length > 0 && <ul className="muted" style={{ paddingLeft: 18, marginTop: 14, fontSize: 14 }}>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      </div>
      {cur && (
        <aside className="info" aria-live="polite">
          <span className="tag muted">{(KIND[cur.kind] ?? KIND.process).word}</span>
          <h3>{cur.label}</h3>
          <p>{cur.desc}</p>
          <p className="muted">{cur.detail}</p>
          {cur.ruby && <p><b>Where Ruby fits:</b> {cur.ruby}</p>}
          {cur.try && (<><pre className="term" style={{ minHeight: 0, background: '#0A0A0A' }}>{cur.try}</pre><p><Link className="btn small ghost" href={`/playground/#c=${b64(cur.try)}`}>Try it in the playground</Link></p></>)}
          {lesson && <p><Link href={lessonUrl(lesson)}>Read: {lesson.title} →</Link></p>}
        </aside>
      )}
    </div>
  );
}
