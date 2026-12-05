import Link from 'next/link';

const pt = (a: number, r: number, c = 300) => [c + r * Math.cos((a * Math.PI) / 180), c + r * Math.sin((a * Math.PI) / 180)] as const;
const P = (...ps: (readonly number[])[]) => ps.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');

/** Top view of a brilliant-cut ruby: an octagonal table, 8 triangles on its sides, and an outer ring of 8 triangles.
 *  Facet i (outer ring) belongs to curriculum module i+1 (ordered by angle from the top, clockwise). */
export function Gem({ links, mini = false }: { links?: { href: string; label: string; m: string; n: number }[]; mini?: boolean }) {
  const R = 270, r = 118, C = 300;
  const G = Array.from({ length: 8 }, (_, i) => pt(i * 45 - 90 - 22.5, R));       // girdle corners
  const T = Array.from({ length: 8 }, (_, i) => pt(i * 45 - 90 - 22.5 + 22.5, r)); // table corners, between girdle corners
  const light = (ang: number) => 0.5 + 0.5 * Math.cos(((ang + 60) * Math.PI) / 180);
  const shade = (k: number) => `hsl(349 ${70 + 15 * k}% ${14 + 34 * k}%)`;
  const side = Array.from({ length: 8 }, (_, i) => ({ pts: [T[(i + 7) % 8], T[i], G[i]], ang: i * 45 - 90 - 22.5 }));
  const ring = Array.from({ length: 8 }, (_, i) => ({ pts: [T[i], G[i], G[(i + 1) % 8]], ang: i * 45 - 90 + 0 }));
  const label = (i: number) => { const c = [T[i], G[i], G[(i + 1) % 8]]; return [(c[0][0] + c[1][0] + c[2][0]) / 3, (c[0][1] + c[1][1] + c[2][1]) / 3]; };
  return (
    <svg className="gem-svg" viewBox="0 0 600 600" role={mini ? 'img' : 'group'} aria-label="Faceted ruby crystal; each outer facet is one curriculum module" width={mini ? 28 : undefined} height={mini ? 28 : undefined} style={mini ? { animation: 'none', width: 28, height: 28 } : undefined}>
      <defs>
        <clipPath id={mini ? 'gc-m' : 'gc'}><polygon points={P(...G)} /></clipPath>
        <linearGradient id="gl" x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".28" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      {!mini && (
        <g stroke="#3A3A3A" strokeWidth="1" fill="none" aria-hidden="true">
          <circle cx={C} cy={C} r="292" strokeDasharray="2 6" /><circle cx={C} cy={C} r="186" strokeDasharray="1 5" />
          <path d="M300 4V596M4 300H596" strokeDasharray="2 8" /><path d="M91 91L509 509M509 91L91 509" strokeDasharray="1 9" />
          <text x="306" y="16" fill="#A8A8A8" fontSize="12" fontFamily="JetBrains Mono" stroke="none">R = 1.00</text>
          <text x="440" y="300" fill="#A8A8A8" fontSize="12" fontFamily="JetBrains Mono" stroke="none" dy="-6">table 0.44 R</text>
        </g>
      )}
      <g>
        <polygon points={P(...T)} fill={shade(0.55)} stroke="#000" strokeOpacity=".5" strokeWidth="1.5" />
        {side.map((s, i) => <polygon key={'s' + i} points={P(...s.pts)} fill={shade(light(s.ang))} stroke="#000" strokeOpacity=".5" strokeWidth="1.5" />)}
        {ring.map((s, i) => {
          const L = links?.[i];
          const poly = <polygon className="facet" points={P(...s.pts)} fill={L ? `var(--${L.m})` : shade(light(s.ang) * 0.9)} stroke="#000" strokeOpacity=".55" strokeWidth="1.5" />;
          if (!L) return <g key={'r' + i}>{poly}</g>;
          const [lx, ly] = label(i);
          return (
            <Link key={'r' + i} href={L.href} aria-label={L.label} tabIndex={-1}>
              {poly}
              <text x={lx} y={ly + 9} textAnchor="middle" fontFamily="Inter Tight Variable, sans-serif" fontWeight="800" fontSize="30" fill="#111" pointerEvents="none">{String(L.n).padStart(2, '0')}</text>
            </Link>
          );
        })}
        <g clipPath={`url(#${mini ? 'gc-m' : 'gc'})`} aria-hidden="true"><rect className="glint" x="0" y="0" width="260" height="600" fill="url(#gl)" transform="skewX(-18)" /></g>
        <g fill="none" stroke="#FFB3C0" strokeOpacity=".55" strokeWidth=".8" aria-hidden="true">
          {G.map((g, i) => <line key={i} x1={T[i][0]} y1={T[i][1]} x2={g[0]} y2={g[1]} />)}
        </g>
        <polygon points={P(...G)} fill="none" stroke="#FF5C78" strokeWidth="2" aria-hidden="true" />
      </g>
    </svg>
  );
}
