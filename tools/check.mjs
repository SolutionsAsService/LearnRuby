// Independent re-verification of everything the site states as run or measured. Fails the build on any drift.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const J = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const errs = []; const need = (c, m) => { if (!c) errs.push(m); };
const ruby = (code, input) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rfc-')); fs.writeFileSync(path.join(d, 'main.rb'), code); const r = spawnSync('ruby', ['main.rb'], { cwd: d, encoding: 'utf8', timeout: 60000, env: { ...process.env, LANG: 'C.UTF-8', RUBYOPT: '' } }); fs.rmSync(d, { recursive: true, force: true }); return r; };
const D = 'content/data';
const lessons = J('src/generated/lessons.json'); const runs = J('src/generated/runs.json');
const lessonIds = new Set(lessons.map((l) => l.id));
let n = { blocks: 0, ex: 0, ref: 0, tries: 0 };

// 1. every recorded lesson output equals a fresh run
for (const track of ['handbook', 'rails', 'stack']) {
  const dir = `content/${track}`; if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const id = f.replace('.md', ''); const rec = runs.runs[`${track}/${id}`] || [];
    const fences = [...fs.readFileSync(`${dir}/${f}`, 'utf8').matchAll(/^```ruby ([^\n]*)\n([\s\S]*?)^```/gm)].map((m, i) => ({ flags: m[1], code: m[2] }));
    // block indexes in the recorded list are indexes among ALL fenced blocks of the lesson, so recount
    const all = [...fs.readFileSync(`${dir}/${f}`, 'utf8').matchAll(/^```([^\n]*)\n([\s\S]*?)^```/gm)].map((m) => ({ info: m[1].trim(), code: m[2] }));
    for (const r of rec) {
      const b = all[r.i]; if (!b) { errs.push(`${track}/${id}: recorded block ${r.i} is gone`); continue; }
      const out = ruby(b.code); n.blocks++;
      const text = (out.stdout + out.stderr).replace(/\s+$/, '').replace(/\/usr\/local\/lib\/ruby\/gems\/[\d.]+\/gems\//g, 'gems/').replace(/\/usr\/local\/lib\/ruby\/[\d.]+\//g, 'ruby/').replace(/\/tmp\/rfc-[^/]+/g, '.');
      const norm = (s) => s.replace(/\/tmp\/rf-[A-Za-z0-9]+/g, '.').replace(/\/tmp\/rfc-[A-Za-z0-9]+/g, '.');
      need(norm(text) === norm(r.output), `${track}/${id} block ${r.i}: recorded output differs from a fresh run`);
      need(r.kind === 'raises' ? out.status !== 0 : out.status === 0, `${track}/${id} block ${r.i}: exit status ${out.status} does not match "${r.kind}"`);
    }
  }
}
// 2. exercises: solution passes everything, starter passes nothing
const harness = fs.readFileSync(`${D}/harness.rb`, 'utf8');
const ex = J(`${D}/exercises.json`);
for (const e of ex) {
  n.ex++;
  const sol = ruby(`${harness}\n${e.solution}\n${e.tests}\n`).stdout; const m = sol.match(/^RESULT (\d+)\/(\d+)/m);
  need(m && m[1] === m[2] && +m[2] >= 4, `exercise ${e.id}: solution does not pass all its checks (${m ? m[0] : 'no result'})`);
  const st = ruby(`${harness}\n${e.starter}\n${e.tests}\n`).stdout; const s = st.match(/^RESULT (\d+)\/(\d+)/m);
  need(s && s[1] === '0', `exercise ${e.id}: the starter already passes ${s ? s[1] : '?'} checks`);
  need(!/Thread|Process|fork|IO\.popen|system\(/.test(e.solution + e.tests), `exercise ${e.id}: uses something the browser runner (WebAssembly) cannot do`);
  need(lessonIds.has(e.topic), `exercise ${e.id}: topic ${e.topic} is not a lesson`);
}
// 3. reference examples
for (const r of J(`${D}/reference.json`)) {
  if (!r.run) continue; n.ref++;
  const o = ruby(r.example); const out = (o.stdout).replace(/\s+$/, '');
  need(o.status === 0 && out === String(r.output ?? '').replace(/\s+$/, ''), `reference ${r.id}: output differs from a fresh run`);
  if (r.see) need(lessonIds.has(r.see), `reference ${r.id}: see ${r.see} is not a lesson`);
}
// 4. atlas and stack geometry, graph connectivity, try-snippets
const rects = (nodes, vb, name) => {
  const rs = nodes.filter((x) => x.kind !== 'boundary');
  for (const a of nodes) need(a.x >= vb[0] && a.y >= vb[1] && a.x + a.w <= vb[2] && a.y + a.h <= vb[3], `${name}: ${a.id} outside the viewBox`);
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i], b = rs[j]; need(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${name}: ${a.id} overlaps ${b.id}`); }
};
for (const d of J(`${D}/atlas.json`)) {
  rects(d.nodes, d.viewBox, `atlas ${d.id}`);
  const ids = new Set(d.nodes.map((x) => x.id)); need(ids.size === d.nodes.length, `atlas ${d.id}: duplicate node id`);
  for (const e of d.edges) need(ids.has(e.from) && ids.has(e.to), `atlas ${d.id}: edge ${e.from}->${e.to} dangling`);
  for (const x of d.nodes) { if (x.lesson) need(lessonIds.has(x.lesson), `atlas ${d.id}: lesson ${x.lesson} missing`); if (x.try) { n.tries++; need(ruby(x.try).status === 0, `atlas ${d.id}/${x.id}: try snippet fails`); } }
}
const st = J(`${D}/stack.json`); rects(st.nodes, st.viewBox || [0, 0, 1000, 560], 'stack');
const g = J(`${D}/graph.json`); const gid = new Set(g.nodes.map((x) => x.id));
const adj = new Map([...gid].map((x) => [x, new Set()])); for (const e of g.edges) { need(gid.has(e.source) && gid.has(e.target), `graph: edge ${e.source}->${e.target} dangling`); adj.get(e.source)?.add(e.target); adj.get(e.target)?.add(e.source); }
const seen = new Set(); const q = [g.nodes[0].id]; while (q.length) { const x = q.pop(); if (seen.has(x)) continue; seen.add(x); adj.get(x)?.forEach((y) => q.push(y)); }
need(seen.size === gid.size, `graph: not connected (${seen.size}/${gid.size})`);
for (const x of g.nodes) if (x.example) { n.tries++; const o = ruby(x.example); need(o.status === 0 && o.stdout.replace(/\s+$/, '') === (x.output ?? '').replace(/\s+$/, ''), `graph ${x.id}: example output differs`); }
// 5. curriculum and projects cross references
const cur = J(`${D}/curriculum.json`), pr = J(`${D}/projects.json`); const pids = new Set(pr.map((p) => p.id));
for (const m of cur) { for (const t of m.topics) if (t.lesson) need(lessonIds.has(t.lesson), `curriculum ${m.id}: ${t.lesson} is not a lesson`); for (const p of m.projects) need(pids.has(p), `curriculum ${m.id}: project ${p} missing`); }
for (const p of pr) for (const r of p.requires) need(lessonIds.has(r), `project ${p.id}: requires ${r}, not a lesson`);
for (const l of lessons) for (const r of l.related) need(lessonIds.has(r), `lesson ${l.id}: related ${r} is not a lesson`);

console.log(errs.length ? errs.map((e) => 'FAIL ' + e).join('\n') : `ok: ${n.blocks} lesson blocks re-run and equal, ${n.ex} exercises (solution passes, starter fails), ${n.ref} reference examples, ${n.tries} diagram/graph snippets, geometry and cross-references consistent`);
process.exit(errs.length ? 1 : 0);
