// Fails when the Shadw/Vercel files disagree, a link is dead, og:image is not absolute, or a printed figure is not in the data.
import fs from 'node:fs';
import path from 'node:path';
const site = 'site', J = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const errs = [], need = (c, m) => { if (!c) errs.push(m); };
const root = J('vercel.json'), inner = J('site/vercel.json'), fluid = J('fluid.json');
need(root.framework === null && root.installCommand === '' && root.buildCommand === '', 'root vercel.json must have no build step');
need(root.outputDirectory === 'site' && inner.outputDirectory === '.', 'outputDirectory: root site, inner .');
need(root.cleanUrls && root.fluid && inner.cleanUrls && inner.fluid, 'cleanUrls and fluid true in both');
need(fluid.project === 'learnruby' && fluid.static_dir === 'site', 'fluid.json project/static_dir');
need(JSON.stringify(fluid.routes) === JSON.stringify([{ pattern: '/', target: 'static' }]), 'fluid.json routes');
need(Object.keys(fluid).sort().join() === 'project,routes,static_dir', 'fluid.json keys');
need(fs.readFileSync('index.html', 'utf8').includes('url=site/'), 'root index.html redirect');
for (const l of fs.readFileSync('.vercelignore', 'utf8').split('\n').filter(Boolean)) need(l.startsWith('/'), `.vercelignore not root-anchored: ${l}`);
const exists = (u) => { const p = path.join(site, decodeURIComponent(u.replace(/^\//, ''))); return (fs.existsSync(p) && fs.statSync(p).isFile()) || fs.existsSync(path.join(p, 'index.html')); };
const pages = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : f === 'index.html' && pages.push(p); } })(site);
for (const f of pages) {
  const h = fs.readFileSync(f, 'utf8'), rel = path.relative(site, f);
  const og = (h.match(/property="og:image" content="([^"]+)"/) || [])[1];
  need(og && og.startsWith('https://learnruby.shadw.app/'), `${rel}: og:image missing or not absolute on the shadw.app address`);
  if (og) need(exists(new URL(og).pathname), `${rel}: og:image file missing from site/`);
  need(/<h1[ >]/.test(h), `${rel}: no h1`);
  for (const m of h.matchAll(/(?:href|src)="(\/[^"#?]*)(?:[#?][^"]*)?"/g)) need(exists(m[1]), `${rel}: dead link ${m[1]}`);
}
const lessons = J('src/generated/lessons.json'), runs = J('src/generated/runs.json');
let outs = 0;
for (const l of lessons) {
  const f = path.join(site, l.track, l.id, 'index.html'); need(fs.existsSync(f), `missing page for ${l.track}/${l.id}`); if (!fs.existsSync(f)) continue;
  const h = fs.readFileSync(f, 'utf8'); const shown = (h.match(/class="out (run|raises)"/g) || []).length; outs += shown;
  need(shown === runs.runs[`${l.track}/${l.id}`].length, `${l.track}/${l.id}: page shows ${shown} recorded outputs, runs.json has ${runs.runs[`${l.track}/${l.id}`].length}`);
}
const home = fs.readFileSync(path.join(site, 'index.html'), 'utf8').replace(/<!-- -->/g, '');
const total = Object.values(runs.runs).reduce((a, v) => a + v.length, 0);
need(home.includes(`${lessons.length} LESSONS`) && home.includes(`${total} RECORDED RUNS`), 'home figures differ from the data');
need(home.includes(`${J('src/generated/exercises.json').length} CHALLENGES`) && home.includes(`${J('src/generated/projects.json').length} PROJECTS`), 'home challenge/project counts differ from the data');
need(fs.existsSync('site/ruby/ruby+stdlib.wasm') && fs.existsSync('site/ruby/worker.js') && fs.existsSync('site/ruby/browser.umd.js'), 'ruby runner files missing from site/');
console.log(errs.length ? errs.map((e) => 'FAIL ' + e).join('\n') : `ok: ${pages.length} pages, config agrees, links resolve, ${outs} recorded outputs shown = runs.json, home figures match the data`);
process.exit(errs.length ? 1 : 0);
