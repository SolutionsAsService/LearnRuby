---
id: garbage-collection
title: Garbage collection and ObjectSpace
track: handbook
module: 3
summary: How CRuby's generational, incremental garbage collector works, and how to observe it with GC.stat, GC.count and ObjectSpace without relying on timing.
related: [threads, performance, enumerators, classes-modules]
refs:
  - [Ruby docs: GC, https://docs.ruby-lang.org/en/3.3/GC.html]
  - [Ruby docs: ObjectSpace, https://docs.ruby-lang.org/en/3.3/ObjectSpace.html]
  - [Ruby docs: ObjectSpace::WeakMap, https://docs.ruby-lang.org/en/3.3/ObjectSpace/WeakMap.html]
  - [Ruby docs: WeakRef, https://docs.ruby-lang.org/en/3.3/WeakRef.html]
version: Ruby 3.3 (CRuby) ; GC.config is Ruby 3.4+ (verified absent in 3.3.6)
---

## 01 — CONCEPT

Ruby manages memory for you: objects are allocated on a managed heap, and the garbage collector (GC) reclaims those that are no longer reachable from the roots (globals, the VM stacks, constants, registers). You never `free` anything. Your job is to avoid creating needless garbage and to avoid keeping references alive by accident, since a leak in Ruby is almost always a reference you still hold (a cache, a global, a growing array), not a missing `free`.

CRuby's collector is a mark-and-sweep design with three refinements worth knowing by name. It is *generational* (since 2.1): objects that survive collections become "old" and are skipped by frequent, cheap *minor* GCs; a *major* GC marks everything. It is *incremental* (since 2.2): marking is split into slices so pauses stay short. And sweeping is lazy: freed slots are reclaimed on demand as allocation needs them. Since 2.7 you can also compact the heap with `GC.compact`. Alternative implementations (JRuby, TruffleRuby) use the JVM's or Graal's collectors instead, so everything here is CRuby-specific.

## 02 — IMPLEMENTATION

You observe the GC through counters, not through events. The block below checks relationships that always hold, so its output is deterministic, and it deliberately prints no raw numbers because their values differ between runs and versions.

```ruby run
def allocated = GC.stat(:total_allocated_objects)

before = allocated
1000.times { Object.new }
puts "allocated at least 1000 more objects: #{allocated - before >= 1000}"

count0 = GC.count
GC.start
puts "GC.start increased GC.count: #{GC.count > count0}"

minor0 = GC.stat(:minor_gc_count)
major0 = GC.stat(:major_gc_count)
GC.start(full_mark: false)
puts "partial GC counted as minor: #{GC.stat(:minor_gc_count) - minor0 == 1}"
puts "partial GC counted as major: #{GC.stat(:major_gc_count) - major0 == 1}"

freed0 = GC.stat(:total_freed_objects)
GC.start
puts "freed objects counter never shrinks: #{GC.stat(:total_freed_objects) >= freed0}"
puts "has generational keys: #{GC.stat.key?(:old_objects) && GC.stat.key?(:minor_gc_count)}"
```

1. `GC.stat(:key)` returns one counter; `GC.stat` returns the whole hash. `total_allocated_objects` only ever increases, so a delta measures allocation in a code region.
2. `GC.start` forces a collection and increments `GC.count`. By default it is a full (major) mark.
3. `GC.start(full_mark: false)` asks for a minor collection, so `minor_gc_count` goes up by one and `major_gc_count` stays put. I observed this in 3.3.6; the docs describe the option, but do not depend on exact counts of automatic collections.
4. Counters such as `heap_live_slots` and `old_objects` show heap size and generation mix; treat them as monitoring signals.

## 03 — INTERNAL MECHANICS

Objects live in fixed-size slots grouped into heap pages. Since Ruby 3.2, variable-width allocation puts small strings, arrays and objects in several size-pool slot sizes. A collection marks every object reachable from the roots and sweeps the rest back onto free lists. The generational trick relies on a *write barrier*: when an old object is made to point to a young one, the VM records that, so a minor GC need only scan the roots plus those remembered old objects. That is why long-lived caches that keep getting new entries cost more than they look.

A GC is triggered when free slots run out or when malloc'd memory grows past a threshold. Because it is automatic, you can only influence it: `GC.disable` suspends it (returning whether it was already disabled), `GC.enable` resumes it, and `GC.compact` defragments the heap. Calling `GC.start` in production code is almost always wrong.

`ObjectSpace` lets you inspect live objects (`each_object`, `count_objects`), and `ObjectSpace::WeakMap` and `WeakRef` hold references the collector may clear. Finalizers (`define_finalizer`) run after an object is collected, or at process exit; they must not close over the object they watch, or it never becomes garbage.

```ruby run
GC.disable
count0 = GC.count
200_000.times { "x" * 10 }
puts "no GC ran while disabled: #{GC.count == count0}"
puts "disable again returns true (already disabled): #{GC.disable}"
puts "enable returns true (was disabled): #{GC.enable}"
GC.start
puts "GC runs again once enabled: #{GC.count > count0}"

class Widget; end
def build = Array.new(3) { Widget.new }

keep = build
puts "live Widgets while referenced: #{ObjectSpace.each_object(Widget).count}"
keep = nil
GC.start
puts "live Widgets after drop and GC: #{ObjectSpace.each_object(Widget).count}"
```

The final line is deterministic here because `build` returned its array and the reference is gone. Ruby's collector scans the machine stack conservatively, so in other code a stale value left in a register or stack slot can keep an object alive, and a "should be freed" check can occasionally fail. Do not build tests that depend on it.

## 04 — COMMON MISTAKES

**Using `objspace` features without requiring them.** `memsize_of`, `trace_object_allocations` and friends live in the `objspace` standard library and are absent by default.

```ruby run raises
puts ObjectSpace.memsize_of("hello")
```

The fix is `require "objspace"` first; `ObjectSpace.memsize_of("hello")` then returns the byte size of the object.

**A cache that never shrinks.** The collector cannot free what is still reachable, which is the common "leak". A `Hash` used as a cache keeps every key alive. A `WeakMap` lets entries disappear when the key is collected, and entries are looked up by object identity.

```ruby run
require "weakref"

cache = {}
cache["a".dup] = :strong
puts "Hash keeps entries: #{cache.size}"

wm = ObjectSpace::WeakMap.new
key = "k".dup
wm[key] = :weak
puts "WeakMap lookup while key is alive: #{wm[key].inspect}"
puts "WeakMap includes key: #{wm.key?(key)}"

ref = WeakRef.new("temp".dup)
puts "WeakRef alive right after creation: #{ref.weakref_alive?}"
```

> **WARNING** The GC may clear a `WeakRef` or `WeakMap` entry at any time after the target becomes unreachable. Never assume it is still there, and never print "was it collected?" in tests: it is non-deterministic.

**Calling `GC.start` to "fix" memory.** It forces a full mark, pausing the program, and does not return memory to the OS in general. If memory grows, find the references (heap dumps with `ObjectSpace.dump_all`, `memory_profiler`), do not collect harder.

## 05 — PRODUCTION APPLICATION

Watch GC as a metric, not a lever. Export `GC.stat` values (`count`, `minor_gc_count`, `major_gc_count`, `heap_live_slots`, `total_allocated_objects`) to your monitoring; a rising `major_gc_count` rate or a heap that grows with traffic points at retained objects. The environment variables `RUBY_GC_HEAP_INIT_SLOTS` and `RUBY_GC_MALLOC_LIMIT*` tune growth; change them only with before/after measurements on production-like load, and I did not measure their effect here.

Forking servers (Puma in cluster mode, Unicorn) rely on copy-on-write: preload the app, then fork, so workers share pages. Fix allocation hot spots first, measuring with `GC.stat` deltas as in the first block, because less garbage beats a cleverer collector.

## Exercise

Write `allocations { ... }` that returns how many objects the block allocated, using `GC.stat(:total_allocated_objects)` before and after. Then show that building 1000 distinct strings allocates at least 1000 objects, while the same code using one frozen string does not.

### Hint
Take the difference of the counter around `yield`. Allocate with `"s" + i.to_s` in a loop; for the contrast use the same frozen object repeatedly, e.g. `s = "s".freeze` outside the block and `s` inside the loop.

### Check
Prints `many strings: true` and `one frozen string: true`.

```ruby run
def allocations
  before = GC.stat(:total_allocated_objects)
  yield
  GC.stat(:total_allocated_objects) - before
end

s = "s".freeze
many = allocations { 1000.times { |i| "s" + i.to_s } }
one  = allocations { 1000.times { s } }

puts "many strings: #{many >= 1000}"
puts "one frozen string: #{one < 100}"
```
