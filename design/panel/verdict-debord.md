# Verdict: Provocateur (Debord), RubyForge 2.0

Grade: B-

Anchor: Debord, thesis 1, "everything that was directly lived has moved away into a representation". The site's body is mostly honest; its hero is the representation.

1. [Medium] Hero sells "Build production software." No production artefact is built or run. Evidence: home-d.png tagline; `production-rails-app` in content/data/projects.json has a test file, but EVIDENCE.md says no Rails app was executed; 10 pages say "production software". Fix: change to what is true ("Run real Ruby. Read production Rails.") or add a visible "deployed here" artefact: one Rack app the site itself serves.

2. [Medium] The evidence file understates the delivery, and the site hides its best fact. content/rails/controllers.md runs `require "action_controller"` through Rack::MockRequest; deployment/authentication cite templates from installed railties 8.1.4.1. That is Rails code executing, not "no Rails executed". Meanwhile only controllers/views/testing say "not run". Fix: label every Rails block with one of three states (run on railties 8.1.4.1 / template quoted from railties / shown only) and total them on the home stats line.

3. [Medium] "148 recorded runs" is dressed as "real Ruby runs, never typed in" (86 occurrences) but recording was on 3.3.6 while the in-browser engine is 3.3.3 on WASM with no threads. Learner output can differ from the recorded output and the claim does not say so. Fix: show the interpreter version beside each recorded output, and flag any block where the two builds differ.

4. [Low] Hero decoration poses as lived code. The floating `def learn(skill)` and `users.where(active: true)` snippets in the hero are not runnable, linked or recorded. Fix: make each one a link to its lesson and run it, or cut it.

5. [Low] Version-dependent Rails statements. Claims checked and sound: CSRF "enabled for new apps by default", `params.expect` (8.0) returning 400, `to_h` raising on unpermitted params. One is soft: "unpermitted keys logs by default in development and test, ignores in production". That comes from the generated environment files, not a framework default, and it is not stated as such. Also not verified: Solid Queue default (background-jobs.md:164) and Kamal/Thruster defaults (atlas.json). Fix: add the phrase "in the generated config" and cite the Rails version next to each default.

6. [Premise] The boldest move still open is a claims ledger. A page that lists every promise (production, real Ruby, Rails coverage) with its status (run, recorded, quoted, unrun) would turn the site's honesty from fine print into its identity, which is the one thing a brochure cannot do. The brief wants "premium"; a premium that audits itself is rarer than the gem. The faceted 8-module gem is handsome but is a diagram of the curriculum, not a lesson; the hero spends its whole first screen on it.

What I could not verify: Rails 8.1 defaults beyond reading the lessons (no Rails source here); that recorded outputs match the in-browser engine; the stated 148/32/18 counts (taken from EVIDENCE.md, not recounted); mobile and lesson-page screenshots (I viewed only home-d.png); the "open source" and "progress stays in your browser" claims.
