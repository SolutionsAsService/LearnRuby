# DESIGN-LOG: RubyForge 2.0

Mode: **Adaptive** (a learning site for a public audience; MAYA). Run type: **Full** (new site from a brief). Cost: lean. Multi-page by design (home, 8 curriculum modules, Handbook, Rails Foundry, Stack, Atlas, Workshop, Playground, Reference, Graph, Projects, Search, About, Build log; 85 pages).

## 1. Traversal Plan and Frontier
Seed: Stance "Ambition Engines"; Muller-Brockmann grid rule; NYCTA/NASA graphics-standards manual systems; "Making and Breaking the Grid"; a dotted counterpoint (field-manual paper zone against the dark hero).
Landing: one composed figure, a top-view brilliant-cut ruby with 8 facets, each facet a module hue linking to its module, so the first screen holds the whole site.
Frontier (open): lesson sidebar order/current marker/collapse; graph label collisions and subset count; claims ledger (run / recorded / quoted / shown only on every Rails block); one canonical name per module; Rails behaviour not executed.

## 2. Decision Records
- **Palette from the topic.** Source: corundum varieties. Ruby is red corundum and is reserved for state and signal; the eight modules take sapphire colours (orange, yellow, green, teal, blue, violet, pink, colourless). Dark zone (obsidian) and paper zone (ivory field manual). Measured min dE76 32.8 dark, 30.3 paper; contrast checked per pair; meaning never by hue alone (module numbers and labels). Advanced pole: gem figure and live Ruby. Acceptable pole: plain docs layout, real code, no tricks.
- **Real execution.** Every `ruby run` block is executed at build time and recorded; browser Ruby is CRuby 3.3.3 on WebAssembly in a Worker with an 8 s kill. Threads unavailable there, so `safe-counter` was replaced by `memoize-macro`.
- **Stack deviates from the master prompt:** no Tailwind, shadcn components, Framer Motion, Monaco, MDX or database. Reason: static deploy on Shadw with no host build; token CSS and CodeMirror keep the page light.
- **Mobile first-screen choice:** gem then legend then h1 on a phone, h1 and both buttons still above 844px.
- **Shadw/Vercel files** committed with the built `site/`; `verify-site` checks them.

## 3. Panel Reports (round 1, bounded)
Panel picked by `scripts/pick_panel.py` for adaptive/full: 8 seats. **Seated: 3** (Cairo, Krug, Debord), one agent each, evidence in `design/panel/EVIDENCE.md`. Not seated: Holmes, Mace, Shklovsky, Bringhurst, Meggs (lean cost). Verdicts: `design/panel/verdict-{cairo,krug,debord}.md` (B+, B-, B-). Resolutions: `design/panel/RESOLUTIONS.md`.

## 4. Anchor Ledger
Anchors used are the seed above; none were rated, and `import_log.py` / `rate_seats.py` were **not run**, so this run is not recorded in the DADA ledger.

## 5. Compliance Check
- Mode and run type stated: yes. Five artifacts: yes (this file).
- Mobile Floor: 12/12 on home, projects, workshop, playground, stack, search, build-log, about, reference, graph. Curriculum, atlas, a lesson: only `mobile_contrast` rows fail, from an instrument parse bug (real ~13:1). Measured on a temp copy with relative asset paths because the instrument loads file://. No real phone.
- Floor rows fixed this run: brand text 12px, 44px targets, 15px body copy, skip link off-screen horizontally, graph hit areas.
- First screen rule: gem complete in first viewport at 1280x800 and 390x844 (screenshots read).
- **Stop conditions: NOT met.** S3 needs two consecutive quiet WHOLE rounds; one round ran and left majors open (see Frontier). The run is incomplete; resume from the Frontier.
- Skipped: full 8-seat panel, second round, 2g re-measure after the last text edits (build and verify ran, floor not re-run), ledger import, real device, a server-side Ruby sandbox, Rails execution, YJIT benchmarks.
