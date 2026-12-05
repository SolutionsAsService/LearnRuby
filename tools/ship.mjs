// Copy the static export (out/) into site/ (committed, so Shadw and Vercel need no build) and write the root files.
import fs from 'node:fs';
const out = 'out', site = 'site';
if (!fs.existsSync(out)) throw new Error('run `next build` first');
fs.rmSync(site, { recursive: true, force: true });
fs.cpSync(out, site, { recursive: true });
const common = { framework: null, installCommand: '', buildCommand: '', cleanUrls: true, fluid: true };
const w = (p, o) => fs.writeFileSync(p, (typeof o === 'string' ? o : JSON.stringify(o, null, 2)) + '\n');
w('vercel.json', { ...common, outputDirectory: 'site' });
w(site + '/vercel.json', { ...common, outputDirectory: '.' });
w('fluid.json', { project: 'learnruby', static_dir: 'site', routes: [{ pattern: '/', target: 'static' }] });
w('index.html', '<!DOCTYPE html>\n<meta charset="utf-8"><title>RubyForge</title>\n<meta http-equiv="refresh" content="0; url=site/">\n<link rel="canonical" href="https://learnruby.shadw.app/">\n<p><a href="site/">RubyForge</a></p>');
w('.vercelignore', ['/node_modules/', '/app/', '/components/', '/lib/', '/content/', '/design/', '/tools/', '/src/', '/.next/', '/out/', '/public/', '/DESIGN-LOG.md', ''].join('\n').trimEnd());
console.log('shipped to site/ with vercel.json, fluid.json, index.html redirect and .vercelignore');
