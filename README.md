# RubyForge 2.0 (LearnRuby)

A multi-page study site for Ruby and Ruby on Rails: 32 lessons (Handbook, Rails Foundry, Stack), 18 exercises you can run in the browser,
a 138-entry reference, 10 interactive diagrams, a 61-concept knowledge graph, 19 projects. Built from `master-prompt.md` with the DADA design skill
(Adaptive mode, Full run). Live address once deployed: https://learnruby.shadw.app

## What is verified, and what is not
Verified by `npm run all` (tokens, palette, content, check, build, ship, verify):
- Every `ruby run` block in the lessons (148) is executed with real Ruby 3.3 at build time and its output is the one shown on the page. `tools/check.mjs` re-runs them independently.
- Every exercise: the reference solution passes all tests, the starter passes none. Reference examples, diagram and graph data, and cross-references are checked too.
- The palette (min dE76 >= 30 between module hues, contrast pairs) and the Shadw/Vercel files (`vercel.json`, `fluid.json`, root redirect, `.vercelignore`).
- The Mobile Floor (touch targets, text size, no sideways scroll) was measured with the DADA instrument. See `DESIGN-LOG.md` for the rows that did not hold and why.

Not verified:
- No Rails application was executed. Rails lessons are written from Rails documentation and experience; Ruby blocks in them are run, Rails behaviour is not. Re-check version-specific claims against your Rails version.
- YJIT and other performance figures were not benchmarked here.
- No real phone, no screen reader session. A server-side Ruby sandbox was not built.
- Blocks marked "shown, not run" are static code.

## Stack, and where it differs from the master prompt
Next.js 16 static export, TypeScript, token-based CSS, CodeMirror 6, d3-force, shiki and marked at build time.
The prompt asked for Tailwind, shadcn components, Framer Motion, Monaco, MDX and a database; none are used. The site is static, so there is no database,
and progress lives in the browser (localStorage). Ruby runs in the browser as CRuby 3.3 on WebAssembly (`@ruby/3.3-wasm-wasi`, about 36 MB, loaded only when you run code); threads are unavailable there.

## Build
```bash
npm install          # .npmrc sets legacy-peer-deps
npm run all          # writes site/ (committed; the host runs no build)
```
Needs Ruby 3.3 on PATH for the content step. Re-running the authentication lessons needs the `bcrypt` gem.
`site/` is what deploys: Shadw and Vercel serve it as plain static files.
