# Evidence for the panel (RubyForge 2.0, Adaptive, Full, lean)

Site: /home/user/learnruby/site (built static) ; served from out/ on http://localhost:4180 for anyone who wants it.
Brief: /home/user/learnruby/master-prompt.md. Palette/tokens: design/tokens.json (corundum varieties: ruby = signal, 8 sapphire colours = 8 modules).
Screenshots (1280x800 "-d", 390x844 "-m"; full-page versions for home and a lesson): design/panel/shots/*.png

Measured (not impressions):
- Mobile Floor (check_floor.py, 360/390/430): home, projects, workshop, playground, stack, search, build-log, about, reference, graph: 12/12.
  curriculum, atlas, a lesson: all rows hold except `mobile_contrast`, whose rows come from the instrument parsing the browser's color-mix result
  `rgb(0.926,0.853,0.812)` as 0-255 values (real colour is about #ECDACF on #111 text, about 13:1). Instrument caveat, not a fix.
  The instrument loads file:// so root-absolute /_next paths were rewritten to relative in a temp copy to measure styled pages.
- Palette (tools/check-palette.mjs): min dE76 32.8 dark zone, 30.3 paper zone; every pair contrast checked.
- Content: 32 lessons, 148 Ruby blocks executed with real Ruby 3.3.6 and recorded, 18 exercises (solution all pass, starter 0 pass),
  108 reference examples, 84 diagram/graph snippets, 61 concept nodes / 106 edges, 10 atlas diagrams, 19 projects. All re-verified by tools/check.mjs.
- First screen: hero gem (8 module facets, each links to its module) complete above the fold at 1280x800 and at 390x844 (gem + legend above the h1 on phone).
- In-browser Ruby: CRuby 3.3.3 on WebAssembly in a Worker, 8 s kill; threads unsupported there (said on the page).
Known limits (say so, do not hide): Rails behaviour is described and some Ruby blocks only "shown, not run"; no Rails app was executed; YJIT numbers not run;
no real phone; stack deviates from the master prompt (no Tailwind/shadcn components/Framer Motion/Monaco/MDX/DB).
