---
id: performance
title: Performance and YJIT
track: handbook
module: 3
summary: Measuring Ruby performance with Benchmark and deterministic proxies (allocations, operation counts), and what YJIT is, how to check for it, and what this lesson could not measure.
related: [garbage-collection, threads, enumerators, fibers]
refs:
  - [Ruby docs: Benchmark, https://docs.ruby-lang.org/en/3.3/Benchmark.html]
  - [Ruby docs: RubyVM::YJIT, https://docs.ruby-lang.org/en/3.3/RubyVM/YJIT.html]
  - [Ruby docs: YJIT (doc/yjit), https://docs.ruby-lang.org/en/3.3/yjit/yjit_md.html]
  - [Ruby docs: GC.stat, https://docs.ruby-lang.org/en/3.3/GC.html#method-c-stat]
version: Ruby 3.3 ; YJIT needs a CRuby built with it (not available in this lesson's build)
---

## 01 — CONCEPT

Performance work is measurement first. Ruby is a dynamic, interpreted language, so intuition about cost is often wrong: an innocent `+=` on a string allocates a new string each time, a `lazy` chain may be slower than plain `map`, the work you think matters often does not. The workflow is: pick a workload that represents reality, measure, change one thing, measure again.

The standard tool is the `benchmark` library. It measures wall-clock and CPU time, which depend on the machine, its load and the day. That is a problem for a lesson whose output must be identical on every run, so this page never prints a timing. Instead it uses two deterministic proxies that correlate with real cost: how many objects a piece of code allocates (`GC.stat(:total_allocated_objects)`) and how many times it calls an expensive operation. These are what you assert on in tests; wall-clock numbers belong in a manual benchmark you run on production-like hardware.

On the runtime side, CRuby 3.1+ can include YJIT, a just-in-time compiler that translates hot Ruby methods to native machine code. It is part of the interpreter, enabled with a flag or environment variable, and speeds up typical Rails workloads noticeably according to its documentation. **What I could not measure:** the Ruby 3.3.6 used to run this lesson was built without YJIT, so I have no YJIT timing, and I claim no speed-up figures.

## 02 — IMPLEMENTATION

First, a helper that counts allocations, and two ways of building a string.

```ruby run
def allocations
  before = GC.stat(:total_allocated_objects)
  yield
  GC.stat(:total_allocated_objects) - before
end

piece = "x".freeze
n = 2000

plus_equals = allocations { s = +""; n.times { s += piece } }
shovel      = allocations { s = +""; n.times { s << piece } }

puts "+= allocates at least n objects: #{plus_equals >= n}"
puts "<< allocates far fewer:          #{shovel < n / 10}"
```

1. `allocations` snapshots `total_allocated_objects` before and after the block; the difference is the allocation count of the work done in between.
2. `piece` is frozen so that building the piece itself does not allocate inside the loop (a string literal without the magic comment allocates each evaluation).
3. `s += piece` is `s = s + piece`: a brand-new string each iteration, so allocations scale with `n` (and copying makes it quadratic in bytes).
4. `s << piece` mutates in place, so allocations stay near zero.
5. The assertions use thresholds, not exact counts, so they hold across versions and runs.

Second, count the *operations* of an algorithm instead of timing it. Here `==` calls are counted by a probe class, comparing `Array#include?` (linear scan) with `Set#include?` (hash lookup).

```ruby run
require "set"

class Probe
  @comparisons = 0
  class << self
    attr_accessor :comparisons
  end

  attr_reader :v
  def initialize(v) = @v = v

  def ==(other)
    Probe.comparisons += 1
    v == other.v
  end
  alias eql? ==

  def hash = v.hash
end

items = Array.new(1000) { |i| Probe.new(i) }
set   = Set.new(items)
needle = Probe.new(999)

Probe.comparisons = 0
items.include?(needle)
puts "Array#include? comparisons: #{Probe.comparisons}"

Probe.comparisons = 0
set.include?(needle)
puts "Set#include? comparisons:   #{Probe.comparisons}"
```

Array search made 1000 equality tests for the last element; the Set made one. This is a count, not a time, and it is the same on every machine.

## 03 — INTERNAL MECHANICS

CRuby's default is a bytecode interpreter (YARV): each method is compiled to instructions run by a loop. Costs come from allocation and GC, method dispatch, and the Ruby-level work itself. `Benchmark.measure` returns a `Benchmark::Tms` with `real`, `utime` and `stime`; `Benchmark.realtime` returns just the wall-clock Float; `Benchmark.bm` prints a table with a `CAPTION` header.

YJIT (written in Rust, based on lazy basic-block versioning) compiles frequently called methods to machine code after a warm-up threshold, using type information observed at run time, and falls back to the interpreter when assumptions fail. Consequences: it needs warm-up before it pays off, it uses additional memory for generated code, and benchmark results must exclude the warm-up phase to be meaningful. You switch it on with the `--yjit` flag, or `RUBY_YJIT_ENABLE=1`, or, in Ruby 3.3, call `RubyVM::YJIT.enable` at boot (a method added in 3.3). It is available only on supported platforms and only if Ruby was compiled with Rust present.

Check for it defensively, because on a build without YJIT even the constant does not exist:

```ruby run
yjit_built_in = defined?(RubyVM::YJIT) ? true : false
puts "YJIT compiled in: #{yjit_built_in}"
puts "YJIT enabled:     #{yjit_built_in && RubyVM::YJIT.enabled?}"
puts "Ruby version:     #{RUBY_VERSION}"
```

The output above describes the build that generated it; on a YJIT-enabled Ruby run with `ruby --yjit script.rb` it would print `true` for both lines. I did not run that, because this Ruby lacks YJIT:

```bash
ruby --yjit script.rb        # enable at start-up
RUBY_YJIT_ENABLE=1 ruby script.rb
ruby --yjit -e 'p RubyVM::YJIT.enabled?'   # => true on a YJIT build
```

`ruby --yjit` on a Ruby without YJIT prints a warning ("Ruby was built without YJIT support") and runs without it.

## 04 — COMMON MISTAKES

**Using `Benchmark` without requiring it.** It is a standard library, not loaded by default.

```ruby run raises
puts Benchmark.realtime { 1000.times { } }.class
```

The fix is `require "benchmark"` at the top.

**Asserting on wall-clock time.** A test like `assert elapsed < 0.1` fails on a busy CI machine and passes on your laptop. Assert on allocations, operation counts, or query counts instead, and keep timing benchmarks out of the test suite. `require "benchmark"` and `Benchmark.measure { }` (a `Benchmark::Tms` with Float `real`, `utime`, `stime`) are fine for manual benchmarks; I verified the result's structure but never print its values.

> **WARNING** One run of one benchmark proves nothing. Warm up, repeat, compare medians, and run on the hardware you deploy to. 

**Optimising before profiling.** Replace guesses with a profiler (`stackprof`, `ruby-prof`, or your APM). Algorithmic changes (the Set example) usually beat micro-tweaks. And do not trade readability for a change you have not measured.

## 05 — PRODUCTION APPLICATION

In production the loop is: measure with an APM or sampling profiler, find the hot path, reduce allocations and database queries (often the real cost in Rails), then re-measure. Add regression guards that are deterministic: allocation-count assertions around critical paths, N+1 query counters, and operation-count tests like the Probe example.

For YJIT: enable it in a canary, compare latency and memory against the control, and watch the extra memory for generated code. `RubyVM::YJIT.runtime_stats` (see its docs) reports how much code was compiled. Whatever you adopt, record the Ruby version and flags beside the numbers, because results move between versions.

## Exercise

Write `assert_allocates_at_most(limit) { ... }` that raises `RuntimeError` when the block allocates more than `limit` objects. Use it to show that appending 500 times with `<<` on a mutable string passes a limit of 50, while `+=` fails it.

### Hint
Reuse the `allocations` helper; compare and `raise` a message that includes both numbers only if you need it (do not print raw counts in the output). Freeze the appended piece so the loop does not allocate it.

### Check
Prints `shovel ok` and `plus_equals rejected`.

```ruby run
def allocations
  before = GC.stat(:total_allocated_objects)
  yield
  GC.stat(:total_allocated_objects) - before
end

def assert_allocates_at_most(limit, &block)
  count = allocations(&block)
  raise "allocation budget exceeded" if count > limit
  true
end

piece = "x".freeze

assert_allocates_at_most(50) { s = +""; 500.times { s << piece } }
puts "shovel ok"

begin
  assert_allocates_at_most(50) { s = +""; 500.times { s += piece } }
rescue RuntimeError
  puts "plus_equals rejected"
end
```
