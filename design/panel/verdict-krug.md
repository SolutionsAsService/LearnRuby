# Verdict: Krug (usability), RubyForge 2.0

Grade: B-

Anchor: Don't Make Me Think. Evidence: EVIDENCE.md and shots only (no live clicking).

Five-second test, 1280x800: Name: RUBYFORGE, clear. Topics: Foundations, Programming, Rails, Production, Backend visible in the legend. First action: red START LEARNING, obvious. Passes. Trace of mark "05": gem facet 05 and legend chip 05 Rails are the same blue; curriculum card 05 is "Ruby on Rails"; atlas plate 05 is "Rails request lifecycle". It touches the gem, the legend, the curriculum card and the atlas. It works, but the names drift (see F2).

Five-second test, 390x844: Gem and legend fill the screen. The h1, the pitch and the buttons are cut off below the legend. The name is only the small header text, and the first action is at the fold edge. A visitor sees a pretty gem, not "learn Ruby".

F1 [major] Mobile first screen leads with decoration. Evidence: home-m.png, gem plus legend before the h1; the buttons sit at y~790. Fix: put h1 and START LEARNING first on phones, with a smaller gem (or the legend only) after them.

F2 [major] The same module has several names. Evidence: nav "Rails Foundry", legend "05 Rails", curriculum "Ruby on Rails", lesson breadcrumb "Rails Foundry / Module 05 / Ruby on Rails". Module 08 is "Our stack" on the gem and "Production Engineering" on the curriculum. Fix: one name per module, used everywhere (nav, legend, card, breadcrumb).

F3 [major] Lesson sidebar fails the trunk test. Evidence: lesson-d.png and lesson-m.png show an alphabetical list ("Real-time features with Action Cable" first), mixed across lessons, with no visible highlight for "Routing" and no previous/next order. On phone, ~30 links push the lesson text below the first screen. Fix: list the current module's lessons in teaching order, mark the current one, collapse the list on mobile behind a "Lessons" button, and add next/prev links at the end.

F4 [minor] Graph edge labels collide with nodes and each other. Evidence: graph-d.png ("control acce", "instantiate" run into Objects, "base of models" over the Active Record label). The first screen is also a heading plus a paragraph before any graph. Fix: show edge labels only on hover or for the focused node, and move the graph up beside the heading.

F5 [minor] Curriculum cards look unclickable. Evidence: curriculum-d.png; the cards are dimmed grey except 01, with "Not started" as the only text and no arrow or "Open" cue. Module 04 sits alone on a separate row without explanation beyond "side route". The numbering also runs 01, 02, 03, 05, 06 along the top row. Fix: add an "Open" label on every card, keep full contrast on the title, and make the order in the row match the numbers.

F6 [minor] Needless words and dead band. Evidence: the "RUBYFORGE 2.0 · THE RUBY ENGINEERING WORKSHOP" eyebrow repeats the header tagline; the stats strip "148 RECORDED RUNS" is jargon; a black empty strip sits under the header on lesson pages (lesson-d.png y 62-85). Fix: cut the eyebrow, say "148 runnable examples", remove the strip.

Good: the workshop screen is the best page. The task, hint, Run Tests button and output all read in one glance, and the shortcut is shown. The atlas cards and the "More" menu cost little thought.

What I could not verify: the click paths (More menu, gem facets, graph node focus), the Run Tests behaviour, the real page order on a phone, and how the lesson looks below the first screen (I did not open the full-page shots). I favour the familiar, so the all-caps display type and the gem-as-nav may work better than I credit.
