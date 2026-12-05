import { readFileSync } from 'node:fs';
import { ratio, dE } from './lib-color.mjs';
const t = JSON.parse(readFileSync('design/tokens.json', 'utf8'));
let bad = 0; const fail = (m) => { bad++; console.log('FAIL', m); };
for (const p of t.pairs) { const z = t.zones[p.zone]; const r = ratio(z[p.fg], z[p.bg]); (r >= p.min ? () => {} : fail.bind(null))(`${p.zone} ${p.role} ${r.toFixed(2)} < ${p.min}`); }
for (const [name, z] of Object.entries(t.zones)) {
  const ms = Object.keys(z).filter((k) => /^m\d$/.test(k));
  for (const m of ms) { const r = ratio(z[m], z.bg); if (r < 3) fail(`${name} ${m} on bg ${r.toFixed(2)} < 3 (marks)`); const c = ratio(z[m], z.card); if (c < 3) fail(`${name} ${m} on card ${c.toFixed(2)} < 3`); }
  const all = [...ms.map((m) => [m, z[m]]), ['ruby', z.ruby]];
  let min = 99;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const d = dE(all[i][1], all[j][1]); min = Math.min(min, d); if (d < 30) fail(`${name} dE ${all[i][0]}/${all[j][0]} ${d.toFixed(1)} < 30`); }
  console.log(`${name}: ${ms.length} module hues + ruby, min pairwise dE76 ${min.toFixed(1)}`);
}
console.log(bad ? `${bad} failure(s)` : 'palette ok');
process.exit(bad ? 1 : 0);
