---
id: enumerators
title: Enumerators and lazy evaluation
track: handbook
module: 2
summary: Enumerator objects, external iteration with next, infinite generators, and Enumerator::Lazy for pipelines that stop early.
related: [blocks-iterators, fibers, arrays-hashes, performance]
refs:
  - [Ruby docs: Enumerator, https://docs.ruby-lang.org/en/3.3/Enumerator.html]
  - [Ruby docs: Enumerator::Lazy, https://docs.ruby-lang.org/en/3.3/Enumerator/Lazy.html]
  - [Ruby docs: Enumerable, https://docs.ruby-lang.org/en/3.3/Enumerable.html]
version: Ruby 3.3
---

## 01 — CONCEPT

An `Enumerator` is an object that represents a sequence and knows how to produce its elements one at a time. Almost every iterating method in Ruby (`each`, `map`, `each_with_index`, `each_slice`, `times`, `chars`) returns an enumerator when you call it without a block. That makes iteration a first-class value you can store, chain, and pull from.

There are two ways to consume one. Internal iteration is the usual one: pass a block and Ruby calls it for each element. External iteration uses `next`, `peek` and `rewind`: you pull values yourself, which lets you interleave two sequences or stop and resume. `Enumerator::Lazy` adds a third idea: methods like `map` and `select` do not run immediately but build a pipeline, so an infinite or huge source costs only as much as you take from it.

## 02 — IMPLEMENTATION

```ruby run
fib = Enumerator.new do |y|
  a, b = 0, 1
  loop do
    y << a
    a, b = b, a + b
  end
end

p fib.take(10)
p fib.lazy.select(&:even?).first(5)
p fib.each_with_index.first(3)

e = [10, 20, 30].each
puts e.next
puts e.peek
puts e.next
puts e.next
begin
  e.next
rescue StopIteration => ex
  puts "StopIteration: #{ex.message}"
end
e.rewind
puts e.next
```

1. `Enumerator.new do |y| ... end` takes a block that receives a yielder `y`. `y << a` hands one value to whoever is consuming. The infinite `loop` is fine because the block only runs as far as the consumer pulls.
2. `fib.take(10)` stops after ten values, so the infinite generator terminates. Without `take` or `first`, calling `fib.to_a` would never return.
3. `fib.lazy.select(&:even?).first(5)` filters an infinite stream. A non-lazy `fib.select(&:even?)` would loop forever.
4. `each_with_index` without a block returns an enumerator of `[value, index]` pairs, which `first(3)` consumes.
5. `[10, 20, 30].each` is an enumerator over the array. `next` advances, `peek` looks without advancing, and past the end `next` raises `StopIteration`. `rewind` starts over.

`with_index(1)`, `each_slice`, `each_cons` and `zip` also work on enumerators, and `Enumerator.produce(seed) { |prev| next_value }` builds an infinite sequence from a seed and a step (used in the exercise).

## 03 — INTERNAL MECHANICS

`Enumerator.new` stores your block. Internal iteration (`each`, `take`, `first`) simply runs the block with a yielder whose `<<` calls the consumer's block. `take(10)` stops early by throwing out of the block after ten values, so the rest of the sequence is never generated.

External iteration (`next`) cannot work that way, because the producer must pause in the middle of the block and resume later. Ruby implements this with a Fiber: the first `next` starts the enumerator's block inside a fiber, each `y << value` suspends it, and the following `next` resumes it. This is why external enumeration is slower than `each`, and why a producer that raised or finished leaves the enumerator remembering that state until `rewind`. See the fibers lesson.

`Enumerator::Lazy` is a subclass. `lazy.map { }` returns a new Lazy that records the operation instead of running it. Elements flow one at a time through the whole chain when a terminal call (`first`, `to_a`, `force`, `each`) pulls them. `eager` converts back. You can see the one-at-a-time order by printing.

```ruby run
log = []
result = (1..Float::INFINITY).lazy
  .map { |n| log << "map #{n}"; n * n }
  .select { |n| log << "select #{n}"; n.odd? }
  .first(2)
p result
puts log

p (1..3).lazy.map { |n| n * 2 }.class
p (1..3).lazy.map { |n| n * 2 }.to_a
```

## 04 — COMMON MISTAKES

**Forcing an infinite non-lazy chain.** `select`, `map` and `sort` on an infinite enumerator need all the elements. Pair an infinite source with `lazy` plus `first`/`take`, or bound it with `take` before the eager step. Bound the stream first (`nat.take(10).select(&:even?)`) or go lazy (`nat.lazy.select(&:even?).first(3)`).

> **WARNING** `nat.select(&:even?)` or `nat.to_a` on an infinite enumerator never returns and grows memory. Always bound the stream first.

**Calling `next` past the end.** `StopIteration` is raised. Plain `loop` rescues it for you and ends quietly.

```ruby run raises
e = [1, 2].each
3.times { puts e.next }
```

The fix is to let `loop` handle the end of the sequence:

```ruby run
e = [1, 2].each
loop { puts e.next }
puts "done"
```

**Expecting lazy to be a speedup.** Lazy avoids building intermediate arrays and lets you stop early, but each element pays extra call overhead. On a small, fully consumed array, `lazy` can be slower than eager methods (I did not benchmark it here). Use it for infinite sources or early exit, and measure before assuming a gain.

**Side effects in lazy chains.** Because evaluation is deferred, a `puts` inside `lazy.map` does not run until something forces the chain, and runs for fewer elements than you expect when you use `first`.

## 05 — PRODUCTION APPLICATION

Enumerators shine for paging and streaming. Wrap a paginated API or a file reader in `Enumerator.new` so callers get one flat sequence and the network or disk is only touched as far as they read. `File.foreach` and `IO#each_line` already return enumerators; `lazy` over a large log file lets you grep and take the first matches without loading the file. In Rails, `find_each` and `in_batches` follow this pattern.

Watch for three things. Do not hand an enumerator whose source holds a connection or cursor to code that may not exhaust it, because the resource is held until the enumerator finishes. External `next` uses a fiber and its own stack, so do not use it in hot loops. And enumerators are single-pass in practice: if the source has side effects (a paginated API), a second traversal repeats them, so memoise with `to_a` when you need to reuse the data.

## Exercise

Write `batches(source, size)` that returns a lazy enumerator of arrays of up to `size` items taken from any enumerable, including an infinite one. Use it to print the first three batches of size 3 from the natural numbers, without hanging.

### Hint
`each_slice(size)` returns an enumerator, and `.lazy` on it makes the chain safe for an infinite source. Build the source with `Enumerator.produce(1) { |n| n + 1 }`.

### Check
The output is `[[1, 2, 3], [4, 5, 6], [7, 8, 9]]` and the script finishes instantly.

```ruby run
def batches(source, size)
  source.each_slice(size).lazy
end

nat = Enumerator.produce(1) { |n| n + 1 }
p batches(nat, 3).first(3)
```
