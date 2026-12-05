# Content contract (RubyForge)

Content is Markdown + JSON, independent of the app. A build step runs every `ruby run` block with real Ruby 3.3 and records the output, so **never type an output by hand**: write the code, run it with `ruby`, fix it until it does what the lesson says.

## Lesson files: `content/handbook/<id>.md`, `content/rails/<id>.md`

```
---
id: blocks                  # = file name
title: Blocks and iterators
track: handbook             # handbook | rails
module: 2                   # curriculum module 1-8 (see content/data/curriculum.json once present)
summary: One sentence, concrete, no marketing.
related: [methods, enumerators]   # ids of other lessons in either track
refs:                        # official documentation only
  - [Ruby docs: Proc, https://docs.ruby-lang.org/en/3.3/Proc.html]
version: Ruby 3.3 ; mark anything newer/older inline as **Ruby 3.4+** etc.
---
```
Body: exactly these five H2 headings in this order, then an exercise:

```
## 01 — CONCEPT              what it is and WHY it exists
## 02 — IMPLEMENTATION       realistic code, explained line by line (a numbered list that refers to line numbers or quoted fragments)
## 03 — INTERNAL MECHANICS    what the interpreter / framework actually does
## 04 — COMMON MISTAKES       real mistakes, shown failing (use `ruby run raises`) then fixed
## 05 — PRODUCTION APPLICATION  how it shows up in a production codebase, and what to watch
## Exercise                   one practical exercise, 3-6 lines of task, plus a `### Hint` and a `### Check` line saying what output proves it works
```
Use a `> **WARNING** ...` blockquote for a red warning label (max 2 per lesson). 500-900 words of prose plus code; depth over length. No placeholder text, no "lorem", no "TODO".

Fenced code info strings:
- ` ```ruby run `        executed by the build; stdout+stderr recorded and shown as the output. Must exit 0.
- ` ```ruby run raises ` executed; must exit non-zero; the error message is recorded.
- ` ```ruby `            shown, NOT executed (illustrative: needs a full Rails app, a network, a database server). Use only when it cannot run; the site labels it "not run here".
- ` ```text `, ` ```bash `, ` ```sql `, ` ```erb ` for non-executed listings.
Each run block is a self-contained script (fresh process). For Rails/ActiveRecord lessons run against in-memory SQLite: `require "active_record"; ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")`. Gems available: activesupport, activerecord, activejob, actionpack, railties, rack, sqlite3 (8.1.x). Check `gem list`. Print with `puts`/`pp`; keep output deterministic (no object ids, times, random). Silence AR's migration chatter with `ActiveRecord::Migration.verbose = false`. Sections that need a full app (controllers over HTTP, views, Action Cable, deployment) may use un-run blocks, but prefer running what can run (e.g. routes via `ActionDispatch::Routing::RouteSet`, controllers via `ActionController::Base` + Rack::MockRequest, jobs via the `:inline` adapter, caching via `ActiveSupport::Cache::MemoryStore`).

Rules: modern Ruby 3.3 / Rails 8.x conventions; say when a feature is version-specific; every claim about behaviour must be something you ran or something in the official docs. If unsure, leave the claim out. Do not touch files outside your assigned ones. Do not commit.

## Lesson ids by track (fixed; link to these in `related`)
handbook: variables-constants(m1) strings-symbols(m1) arrays-hashes(m1) methods(m1) blocks-iterators(m2) classes-modules(m2) mixins(m2) exceptions(m2) enumerators(m2) fibers(m3) threads(m3) metaprogramming(m3) garbage-collection(m3) performance(m3)
rails: mvc-architecture(m5) routing(m5) controllers(m5) active-record(m5) migrations(m5) associations(m5) validations(m5) views(m5) rest-apis(m5) authentication(m6) background-jobs(m6) action-cable(m6) caching(m6) testing(m6) deployment(m6)
stack: ruby-tooling(m4) ruby-and-node(m8) service-boundaries(m7)

## Data files: `content/data/*.json` (valid JSON, UTF-8, no comments)
Shapes are given in each task. Code inside JSON strings is a normal Ruby source string. Anything marked `"run": true` is re-executed by `tools/check.mjs` with real Ruby and its recorded `output` must equal the actual stdout (trailing newline trimmed), so run it yourself and paste the real output.

## Harness for exercises: `content/data/harness.rb` (provided)
Tests use `check "name" do ... end` with helpers `eq(actual, expected)`, `truthy(x)`, `raises(ErrorClass) { ... }`. A runner concatenates harness + learner code + tests and prints `PASS name` / `FAIL name: message` lines then `RESULT passed/total`.
