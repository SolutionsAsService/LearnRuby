// content/**/*.md + content/data/*.json -> src/generated/*.json (+ public/search-index.json, public/ruby/*)
// Every ```ruby run``` block is executed with the real Ruby on this machine and its output recorded.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

// Front matter is parsed by hand: summaries contain ": " and backticks, which strict YAML rejects.
function parseMatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error('no front matter');
  const data = {}; let list = null;
  for (const line of m[1].split('\n')) {
    const item = line.match(/^\s+-\s+\[(.+)\]\s*$/);
    if (item && list) { const body = item[1]; const k = body.lastIndexOf(', http'); list.push([body.slice(0, k).trim(), body.slice(k + 2).trim()]); continue; }
    const kv = line.match(/^([A-Za-z_]+):\s*(.*)$/); if (!kv) continue;
    const [, k, v] = kv; list = null;
    if (k === 'refs') { data.refs = list = []; continue; }
    if (/^\[.*\]$/.test(v.trim())) data[k] = v.trim().slice(1, -1).split(',').map((x) => x.trim()).filter(Boolean);
    else data[k] = /^\d+$/.test(v.trim()) ? Number(v.trim()) : v.replace(/\s+#.*$/, '').trim();
  }
  return { data, content: m[2] };
}
import { Marked } from 'marked';
import { createHighlighter } from 'shiki';

const OUT = 'src/generated';
fs.mkdirSync(OUT, { recursive: true });
const rubyV = spawnSync('ruby', ['-v'], { encoding: 'utf8' }).stdout.trim();
const rubyShort = (rubyV.match(/ruby (\d+\.\d+\.\d+)/) || [])[1] || '?';

const theme = {
  name: 'rubyforge', type: 'dark',
  colors: { 'editor.background': '#1B1B1B', 'editor.foreground': '#F1EBDD' },
  tokenColors: [
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#A8A8A8', fontStyle: 'italic' } },
    { scope: ['keyword', 'storage', 'keyword.control', 'keyword.operator.logical', 'variable.language'], settings: { foreground: '#FF6B86' } },
    { scope: ['string', 'string.quoted', 'punctuation.definition.string'], settings: { foreground: '#F2C14E' } },
    { scope: ['constant.numeric', 'constant.language', 'constant.other.symbol', 'punctuation.definition.constant'], settings: { foreground: '#7FB0FF' } },
    { scope: ['entity.name.class', 'entity.name.type', 'support.class', 'entity.other.inherited-class', 'support.type'], settings: { foreground: '#FF8A3D' } },
    { scope: ['entity.name.function', 'support.function', 'meta.function-call'], settings: { foreground: '#4CC38A' } },
    { scope: ['variable.other.readwrite.instance', 'variable.other.readwrite.class', 'variable.other.readwrite.global'], settings: { foreground: '#2FC4D6' } },
    { scope: ['entity.name.tag', 'meta.tag'], settings: { foreground: '#FF6B86' } },
    { scope: ['entity.other.attribute-name', 'support.type.property-name'], settings: { foreground: '#C98CFF' } },
  ],
};
const LANGS = ['ruby', 'bash', 'shell', 'ts', 'typescript', 'yaml', 'sql', 'erb', 'json', 'html', 'javascript', 'dockerfile', 'text', 'diff', 'toml', 'ini'];
const hl = await createHighlighter({ themes: [theme], langs: LANGS.filter((l) => l !== 'text') });
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function highlight(code, lang) {
  const l = lang === 'text' || !LANGS.includes(lang) ? null : lang;
  if (!l) return `<pre class="shiki"><code>${esc(code)}</code></pre>`;
  return hl.codeToHtml(code, { lang: l, theme: 'rubyforge' });
}

// ---- run queue ----------------------------------------------------------------
const jobs = [];
function runRuby(code) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-'));
    fs.writeFileSync(path.join(dir, 'main.rb'), code);
    const p = spawn('ruby', ['main.rb'], { cwd: dir, env: { ...process.env, LANG: 'C.UTF-8', RUBYOPT: '' } });
    let out = '', err = '';
    const to = setTimeout(() => p.kill('SIGKILL'), 45000);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (status) => {
      clearTimeout(to);
      fs.rmSync(dir, { recursive: true, force: true });
      const clean = (s) => s.replace(/\/usr\/local\/lib\/ruby\/gems\/[\d.]+\/gems\//g, 'gems/').replace(/\/usr\/local\/lib\/ruby\/[\d.]+\//g, 'ruby/').replace(new RegExp(dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '.');
      resolve({ status, output: (clean(out) + clean(err)).replace(/\s+$/, '') });
    });
  });
}
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k]); } })); }

// ---- markdown ----------------------------------------------------------------
const stats = { run: 0, raises: 0, unrun: 0 };
function makeMarked(lessonId, collect) {
  const m = new Marked();
  m.use({
    renderer: {
      code({ text, lang }) {
        const info = (lang || 'text').split(/\s+/);
        const l = info[0] || 'text';
        const flags = info.slice(1);
        const id = collect.length;
        const isRuby = l === 'ruby';
        const kind = isRuby && flags.includes('run') ? (flags.includes('raises') ? 'raises' : 'run') : 'static';
        const entry = { lessonId, id, code: text, kind, lang: l };
        collect.push(entry);
        const label = kind === 'run' ? 'ruby · run' : kind === 'raises' ? 'ruby · raises an error' : isRuby ? 'ruby · not run here' : l;
        const b64 = Buffer.from(text).toString('base64');
        const copyOnly = !isRuby;
        return `<figure class="code ${kind}" data-b64="${b64}"><figcaption><span class="lang">${esc(label)}</span><span class="acts"><button type="button" data-act="copy">Copy</button>${isRuby ? '<button type="button" data-act="play">Open in playground</button>' : ''}</span></figcaption>${highlight(text, l)}<!--OUT:${lessonId}:${id}--></figure>`;
      },
      blockquote({ tokens }) {
        const inner = this.parser.parse(tokens);
        if (/^\s*<p><strong>WARNING<\/strong>/i.test(inner)) return `<aside class="warn" role="note"><span class="tag">WARNING</span>${inner.replace(/<strong>WARNING<\/strong>\s*:?\s*/i, '')}</aside>`;
        return `<blockquote>${inner}</blockquote>`;
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        const ext = /^https?:/.test(href);
        return `<a href="${esc(href)}"${ext ? ' rel="noopener" target="_blank"' : ''}${title ? ` title="${esc(title)}"` : ''}>${text}</a>`;
      },
    },
  });
  return m;
}
const strip = (html) => html.replace(/<figure[\s\S]*?<\/figure>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s) => (s.match(/\S+/g) || []).length;

const TRACKS = [['handbook', 'content/handbook'], ['rails', 'content/rails'], ['stack', 'content/stack']];
const lessons = [];
const allBlocks = [];
const problems = [];
for (const [track, dir] of TRACKS) {
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md')).sort()) {
    const raw = parseMatter(fs.readFileSync(path.join(dir, f), 'utf8'));
    const fm = raw.data;
    const id = f.replace(/\.md$/, '');
    if (fm.id !== id) problems.push(`${dir}/${f}: front matter id "${fm.id}" != file name`);
    const blocks = [];
    const marked = makeMarked(`${track}/${id}`, blocks);
    const parts = raw.content.split(/^## /m).slice(1);
    const sections = []; let exercise = null;
    for (const part of parts) {
      const nl = part.indexOf('\n');
      const head = part.slice(0, nl).trim(); const body = part.slice(nl + 1);
      const mm = head.match(/^(\d\d)\s*[—–-]\s*(.+)$/);
      if (mm) sections.push({ n: mm[1], title: mm[2].trim(), html: marked.parse(body) });
      else if (/^exercise/i.test(head)) {
        const hint = body.split(/^### Hint\s*$/m);
        const task = hint[0]; let hintMd = '', checkMd = '';
        if (hint[1]) { const c = hint[1].split(/^### Check\s*$/m); hintMd = c[0]; checkMd = c[1] || ''; } else { const c = task.split(/^### Check\s*$/m); checkMd = c[1] || ''; }
        exercise = { task: marked.parse(hint[1] ? task : task.split(/^### Check\s*$/m)[0]), hint: hintMd.trim() ? marked.parse(hintMd) : '', check: checkMd.trim() ? marked.parse(checkMd) : '' };
      }
    }
    const nums = sections.map((s) => s.n).join(',');
    if (nums !== '01,02,03,04,05') problems.push(`${track}/${id}: sections are "${nums}", need 01..05`);
    if (!exercise) problems.push(`${track}/${id}: no Exercise section`);
    lessons.push({ id, track, module: fm.module, title: fm.title, summary: fm.summary, related: fm.related || [], refs: (fm.refs || []).map((r) => (Array.isArray(r) ? { title: r[0], url: r[1] } : r)), version: fm.version || '', sections, exercise, blocks });
    allBlocks.push(...blocks);
  }
}
if (problems.length) { console.error(problems.join('\n')); }

const runnable = allBlocks.filter((b) => b.kind !== 'static');
let done = 0;
await pool(runnable, 4, async (b) => {
  const r = await runRuby(b.code);
  b.result = r; done++;
  const ok = b.kind === 'run' ? r.status === 0 : r.status !== 0;
  if (!ok) problems.push(`${b.lessonId} block ${b.id} (${b.kind}) exited ${r.status}: ${r.output.split('\n').slice(0, 3).join(' | ')}`);
  if (/\/(usr|root|home|tmp)\//.test(r.output)) problems.push(`${b.lessonId} block ${b.id}: output contains a local path`);
});

const runs = {};
for (const l of lessons) {
  const render = (html) => html.replace(/<!--OUT:([^:]+\/[^:]+):(\d+)-->/g, (_, lid, i) => {
    const b = l.blocks[Number(i)];
    if (!b || !b.result) { stats.unrun++; return ''; }
    stats[b.kind]++;
    return `<div class="out ${b.kind}"><div class="out-h"><span>${b.kind === 'raises' ? 'Raised, as expected' : 'Output'}</span><span class="rec">recorded · Ruby ${rubyShort}</span></div><pre>${esc(b.result.output) || '<span class="empty">(no output)</span>'}</pre></div>`;
  });
  l.sections = l.sections.map((s) => ({ ...s, html: render(s.html) }));
  if (l.exercise) l.exercise = { task: render(l.exercise.task), hint: render(l.exercise.hint), check: render(l.exercise.check) };
  runs[`${l.track}/${l.id}`] = l.blocks.filter((b) => b.result).map((b) => ({ i: b.id, sha: crypto.createHash('sha1').update(b.code).digest('hex').slice(0, 10), kind: b.kind, status: b.result.status, output: b.result.output }));
  l.stats = { runBlocks: l.blocks.filter((b) => b.kind !== 'static').length, staticRuby: l.blocks.filter((b) => b.kind === 'static' && b.lang === 'ruby').length, words: words(strip(l.sections.map((s) => s.html).join(' '))) };
  l.toc = l.sections.map((s) => ({ n: s.n, title: s.title }));
  delete l.blocks;
}
fs.writeFileSync(`${OUT}/lessons.json`, JSON.stringify(lessons));
fs.writeFileSync(`${OUT}/runs.json`, JSON.stringify({ ruby: rubyShort, runs }, null, 1));


// ---- home page code laboratory: three examples, each run for real ---------------
const LAB = [
  { id: 'classes', concept: 'Classes and objects', objective: 'Define a class, keep state in instance variables, and see attr_accessor generate the readers and writers.', steps: ['Read the class: initialize runs on Developer.new.', 'attr_accessor defines name, name=, skills and skills=.', 'Press Run, then change a skill and run again.'],
    code: `class Developer\n  attr_accessor :name, :skills\n\n  def initialize(name)\n    @name = name\n    @skills = []\n  end\n\n  def learn(skill)\n    @skills << skill\n    puts "#{name} learned #{skill}"\n  end\nend\n\ndeveloper = Developer.new("Engineer")\n\ndeveloper.learn("Ruby")\ndeveloper.learn("Rails")\n` },
  { id: 'blocks', concept: 'Blocks and enumerables', objective: 'Pass behaviour to a method as a block and chain enumerable methods.', steps: ['select keeps the items for which the block is true.', 'map transforms each one; sum folds them.', 'Change the predicate and run again.'],
    code: `orders = [{ id: 1, total: 40 }, { id: 2, total: 250 }, { id: 3, total: 90 }]\n\nbig = orders.select { |o| o[:total] > 50 }\nputs big.map { |o| o[:id] }.inspect\nputs big.sum { |o| o[:total] }\n` },
  { id: 'hashes', concept: 'Hashes with defaults', objective: 'Count things without nil checks by giving a Hash a default value.', steps: ['Hash.new(0) returns 0 for a missing key.', 'tally does the same counting in one call.', 'Try Hash.new { |h, k| h[k] = [] } for grouping.'],
    code: `words = %w[ruby rails ruby gem rails ruby]\n\ncounts = Hash.new(0)\nwords.each { |w| counts[w] += 1 }\np counts\np words.tally == counts\n` },
];
await pool(LAB, 3, async (e) => { e.output = (await runRuby(e.code)).output; });
fs.writeFileSync(`${OUT}/lab.json`, JSON.stringify(LAB));

// ---- data files -----------------------------------------------------------------
const D = 'content/data';
const dataFiles = ['curriculum', 'projects', 'exercises', 'reference', 'atlas', 'graph', 'stack'];
const data = {};
for (const n of dataFiles) {
  const p = `${D}/${n}.json`;
  if (!fs.existsSync(p)) { problems.push(`${p} missing (not yet delivered)`); data[n] = null; continue; }
  try { data[n] = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { problems.push(`${p}: ${e.message}`); data[n] = null; continue; }
  fs.writeFileSync(`${OUT}/${n}.json`, JSON.stringify(data[n]));
}

// project guidance and test skeletons are rendered at build time too
if (data.projects) {
  const pm = makeMarked('projects', []);
  for (const p of data.projects) { p.guidanceHtml = pm.parse(p.guidance || '').replace(/<!--OUT:[^>]*-->/g, ''); p.testsHtml = highlight(p.tests || '', 'ruby'); }
  fs.writeFileSync(`${OUT}/projects.json`, JSON.stringify(data.projects));
}
fs.writeFileSync(`${OUT}/harness.json`, JSON.stringify({ text: fs.readFileSync(`${D}/harness.rb`, 'utf8') }));

// ---- ruby.wasm for the browser --------------------------------------------------
const wasmDir = 'node_modules/@ruby/3.3-wasm-wasi/dist';
fs.copyFileSync(`${wasmDir}/ruby+stdlib.wasm`, 'public/ruby/ruby+stdlib.wasm');
fs.copyFileSync('node_modules/@ruby/wasm-wasi/dist/browser.umd.js', 'public/ruby/browser.umd.js');

// ---- search index ---------------------------------------------------------------
const idx = [];
for (const l of lessons) {
  const url = `/${l.track}/${l.id}/`;
  idx.push({ t: l.title, u: url, k: l.track === 'rails' ? 'Rails Foundry' : l.track === 'stack' ? 'Stack' : 'Handbook', x: `${l.summary} ${strip(l.sections.map((s) => s.html).join(' '))}`.slice(0, 1600) });
}
for (const r of data.reference || []) idx.push({ t: r.name, u: `/reference/#${r.id}`, k: `Reference · ${r.group}`, x: `${r.signature} ${r.summary}` });
for (const g of (data.graph && data.graph.nodes) || []) idx.push({ t: g.label, u: `/graph/#${g.id}`, k: 'Concept', x: g.summary });
for (const e of data.exercises || []) idx.push({ t: e.title, u: `/workshop/#${e.id}`, k: 'Exercise', x: e.instructions });
for (const p of data.projects || []) idx.push({ t: p.title, u: `/projects/${p.id}/`, k: 'Project', x: p.summary });
for (const a of data.atlas || []) idx.push({ t: a.title, u: `/atlas/${a.id}/`, k: 'Atlas', x: a.intro });
fs.writeFileSync('public/search-index.json', JSON.stringify(idx));

console.log(`lessons: ${lessons.length} (${lessons.map((l) => l.id).join(', ')})`);
console.log(`ruby ${rubyShort}: ${runnable.length} blocks executed, ${done} finished; ${allBlocks.length - runnable.length} shown without running`);
if (problems.length) { console.error('\nPROBLEMS:\n' + problems.map((p) => ' - ' + p).join('\n')); process.exit(process.argv.includes('--allow-missing') ? 0 : 1); }
