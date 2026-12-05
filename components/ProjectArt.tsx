import type { Project } from '../lib/data';

/** A blueprint of the project's own architecture: one band per layer, one box per part. Drawn from projects.json, so it cannot drift. */
export function ProjectArt({ p, height = 170 }: { p: Project; height?: number }) {
  const m = Math.min(8, Math.max(1, ...p.modules.slice(-1)));
  const L = p.architecture; const W = 400, H = 200, pad = 14;
  const bandH = (H - pad * 2) / L.length;
  return (
    <svg className="ill" viewBox={`0 0 ${W} ${H}`} width="100%" height={height} aria-hidden="true" preserveAspectRatio="xMidYMid slice" style={{ display: 'block' }}>
      <g stroke="#2A2A2A" strokeWidth="1">{Array.from({ length: 9 }, (_, i) => <line key={'v' + i} x1={i * 50} y1="0" x2={i * 50} y2={H} />)}{Array.from({ length: 5 }, (_, i) => <line key={'h' + i} x1="0" y1={i * 50} x2={W} y2={i * 50} />)}</g>
      {L.map((l, i) => {
        const y = pad + i * bandH, n = l.parts.length, gap = 6, bw = (W - pad * 2 - gap * (n - 1)) / n;
        return (
          <g key={i}>
            <line x1={pad} y1={y + bandH - 2} x2={W - pad} y2={y + bandH - 2} stroke="#3A3A3A" strokeDasharray="2 4" />
            {l.parts.map((_, j) => <rect key={j} x={pad + j * (bw + gap)} y={y + 5} width={bw} height={bandH - 14} fill={i === 0 ? `var(--m${m})` : 'none'} fillOpacity={i === 0 ? 0.85 : 1} stroke={`var(--m${m})`} strokeWidth="1.5" />)}
            {i < L.length - 1 && <path d={`M${W / 2} ${y + bandH - 7}v5`} stroke="#D9D3C4" strokeWidth="1.5" />}
          </g>
        );
      })}
      <text x={W - pad} y={H - 3} textAnchor="end" fill="#A8A8A8" fontSize="12" fontFamily="JetBrains Mono">{L.length} LAYERS · {L.reduce((a, l) => a + l.parts.length, 0)} PARTS</text>
    </svg>
  );
}
