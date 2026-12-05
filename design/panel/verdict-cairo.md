# Verdict: Evidence / measurement (Cairo)

Grade: B+

Ran `node tools/check.mjs`: "ok: 148 lesson blocks re-run and equal, 18 exercises, 108 reference examples, 84 diagram/graph snippets". I also recounted from content/data/*.json and content/{handbook,rails,stack}/*.md.

Verified true: hero "32 LESSONS" (32 md files, 32 distinct track/lesson pairs), "148 RECORDED RUNS" (check.mjs), "18 CHALLENGES" (exercises.json = 18), "19 PROJECTS" (projects.json = 19), graph "61 concepts, 106 relations" (graph.json), curriculum "168 hours" (sum of hours) and "79 topics". Hero gem is complete above the fold at 1280x800 and 390x844, and its facets are 01-08, so the legend matches it.

## Findings

1. **major: two different "lesson" counts.** Curriculum page: "56 of them have a written lesson today". Home page: "32 LESSONS". The data has 56 topic rows with a non-null `lesson`, but only 32 distinct lesson files, because several topics point at the same lesson (e.g. handbook/arrays-hashes, classes-modules). Reader cannot reproduce 56 as lessons. Fix: say "56 topics are covered by 32 lessons", or use 32 on both pages.

2. **major: module names differ between hero legend and curriculum cards.** Legend: 06 Production, 07 Backend, 08 Our stack. Curriculum cards headline 06 "Backend Engineering", 07 "Distributed Systems", 08 "Production Engineering" (the data `journey` field) with the legend-like name as small subtitle. Curriculum.json `short`: 06 "Production Rails", 07 "Services and queues", 08 "Ruby with Node". Three naming schemes for the same colour-coded modules; "08 Production Engineering" vs "06 Production" invites mix-ups. Fix: one canonical name per module, used on the gem legend, cards and lesson headers.

3. **minor: curriculum card order.** Cards run 01,02,03,05,06,07,08 with 04 placed below as a "side route". Legitimate, but the numbering gap reads as an omission, and the gem shows 04 as a peer. Fix: label the gap ("04 is a side route, below") or keep the gem and curriculum consistent.

4. **minor: graph labels collide.** In graph-d.png edge labels overlap node labels ("control acce..." clipped by Classes, "instantiate" under Objects, "Active Record" over "class methods"). Graph shows 61/106 only after "Show all"; the default view is a subset and the count caption does not say how many nodes are drawn now. Fix: state "showing N of 61 around Classes", and drop edge labels unless hovered.

5. **minor: "recorded runs" vs "lessons" scope.** 148 blocks were run (verified), but EVIDENCE admits some blocks are "shown, not run" and no Rails app was executed. The home line "148 RECORDED RUNS" is true but a reader may read it as covering Rails. Fix: add "(Ruby only)" on the about/stack page or beside the figure.

6. **minor: instrument caveat unresolved.** `mobile_contrast` fails by the instrument misparsing `color-mix` output, so it is a measuring bug, not evidence of 13:1. I recomputed nothing there. Fix: make check_floor.py convert `rgb(0.926,...)` (0-1 floats) and rerun.

## What I could not verify
- The mobile floor script rows (not run; relied on EVIDENCE.md).
- Palette dE figures (tools/check-palette.mjs not run).
- In-browser Ruby 3.3.3 WebAssembly behaviour and the 8 s kill (needs a live browser).
- That the 32 lesson pages' prose claims (limits/defaults) match Ruby/Rails behaviour; I audited counts, not sentences.
- The full-page screenshots of lesson and atlas; I viewed only home, curriculum and graph at 1280 and home at 390.
