---
id: blocks-iterators
title: Blocks and iterators
track: handbook
module: 2
summary: How yield, blocks, procs and lambdas differ in arity and return behaviour, and how closures capture variables.
related: [methods, enumerators, classes-modules]
refs:
  - [Ruby docs: Proc, https://docs.ruby-lang.org/en/3.3/Proc.html]
  - [Ruby docs: Calling Methods (block argument), https://docs.ruby-lang.org/en/3.3/syntax/calling_methods_rdoc.html]
  - [Ruby docs: Kernel#lambda, https://docs.ruby-lang.org/en/3.3/Kernel.html#method-i-lambda]
version: Ruby 3.3 ; the implicit block parameter `it` is Ruby 3.4+
---

## 01 — CONCEPT

A **block** is a chunk of code passed to a method alongside its normal arguments, written `{ |x| ... }` or `do |x| ... end`. The method runs it with `yield`. Blocks are how Ruby does iteration, resource handling (`File.open(path) { |f| ... }`), callbacks, and DSLs; there is no `for` loop culture and no separate "lambda syntax" for the common case.

A block is not an object by default. Capture it with `&blk` and you get a `Proc`; create one with `proc { }`, `Proc.new { }` or `lambda { }` / `->(x) { }`. A proc and a lambda are both `Proc` objects, but they differ in two ways that matter: **argument strictness** (lambdas check arity like methods) and **what `return` means**. Blocks are also **closures**: they keep access to the local variables where they were written, even after that scope has returned.

## 02 — IMPLEMENTATION

```ruby run
def each_pair_sum(numbers)
  return :no_block unless block_given?

  numbers.each_cons(2) { |a, b| yield a + b }
  :done
end

p each_pair_sum([1, 2, 3, 4])
collected = []
status = each_pair_sum([1, 2, 3, 4]) { |sum| collected << sum }
p status, collected

first_big = [3, 8, 12, 5].each { |n| break n if n > 7 }
p first_big
p [1, 2, 3, 4].map { |n| next 0 if n.odd?; n * 10 }
p %w[a b].each_with_index.map { |s, i| "#{i}:#{s}" }
```

1. `block_given?` guards against a missing block; without it, `yield` raises `LocalJumpError` ("no block given").
2. `yield a + b` passes one value to the block. The block receives it as `sum`.
3. `break n` stops the **method that received the block** (`each`) and makes that call return `n`. `next 0` only ends the current block invocation and supplies its value.
4. `each_with_index.map` chains iterators; the block's `|s, i|` destructures the `[element, index]` pair.

Proc versus lambda:

```ruby run
def run_proc
  pr = proc { return :from_proc }
  pr.call
  :after_proc
end

def run_lambda
  lm = -> { return :from_lambda }
  lm.call
  :after_lambda
end

p run_proc
p run_lambda

pr = proc { |a, b| [a, b] }
lm = lambda { |a, b| [a, b] }
p pr.call(1)
p pr.call(1, 2, 3)
p pr.call([4, 5])
p lm.arity, pr.arity, lm.lambda?
begin
  lm.call(1)
rescue ArgumentError => e
  puts e.message
end
```

`return` in a proc returns from the **enclosing method** (`run_proc` never reaches `:after_proc`). `return` in a lambda returns from the lambda only. A proc is lenient: missing arguments become `nil`, extras are dropped, and a single array argument is auto-splatted. A lambda enforces its arity like a method.

Closures capture variables, not values:

```ruby run
def make_counter
  count = 0
  increment = -> { count += 1 }
  read = -> { count }
  [increment, read]
end

inc, read = make_counter
3.times { inc.call }
p read.call

x = 10
[1, 2].each { |n; x| x = n }
p x
y = 1
[5].each { |n| y = n }
p y
adder = ->(a, b) { a + b }
p adder.curry[1][2]
p %w[1 2 3].map(&method(:Integer))
p [1, 2, 3].sum(&:succ)
```

The two lambdas in `make_counter` share one `count` that outlives the method call. `|n; x|` declares `x` as block-local, so the outer `x` stays `10`; without it, `y = n` rewrites the outer variable. `&:succ` converts a symbol to a proc, and `&method(:Integer)` converts a `Method`.

## 03 — INTERNAL MECHANICS

A block is compiled with the surrounding method. At the call, the interpreter passes a block handler alongside the arguments instead of allocating an object; `yield` is a very cheap jump into the block's frame. A `Proc` is only allocated when you capture it with `&blk` or `proc`/`lambda`, which also captures the **binding** (the enclosing local variables). This is why a `&blk` parameter costs more than a bare `yield`, and why a captured proc keeps the surrounding variables alive.

`break`, `next` and `return` are implemented as non-local control flow. `break` unwinds to the method that was given the block; `next` unwinds the block frame only; `return` in a proc unwinds to the **defining method's** frame. If that method has already returned, there is nowhere to go and Ruby raises `LocalJumpError`. A lambda gets its own return target, so it never hits that case. Argument handling follows the same split: a block called with `yield` or a proc applies the lenient "block semantics", while lambda and method calls apply strict arity.

**Ruby 3.4+** adds the implicit parameter `it` (`[1, 2].map { it * 2 }`); in 3.3 use `_1` for a single numbered parameter, or name the parameter.

## 04 — COMMON MISTAKES

**Returning from a proc after its method has finished.**

```ruby run raises
def build_validator
  proc { |value| return false if value.nil?; true }
end

validator = build_validator
puts validator.call(nil)
```

The proc's home method (`build_validator`) has already returned, so its `return` has nowhere to go and the call raises `LocalJumpError: unexpected return`. Written as a lambda (`->(value) { ... }`) it would return from the lambda itself and work.

> **WARNING** `return` inside a block you pass to `each` returns from the surrounding method (usually what you want), but `return` inside a stored proc is a time bomb. Store lambdas, not procs, when you need a callable value.

**Forgetting that `break` leaves the method.** `[1, 2, 3].each { |n| break if n == 2 }` returns `nil`, not the array; use `find`, `take_while` or `each_with_object` when you want a result.

**Treating a block as a lambda.** `def apply; yield(1, 2); end` with `apply { |a| a }` silently drops `2`. Convert to a lambda when you want strict arity.

## 05 — PRODUCTION APPLICATION

Production Ruby is block-structured: `File.open`, `Mutex#synchronize`, `ActiveRecord::Base.transaction`, `Benchmark.realtime`, and `Rails.logger.tagged` all follow the "set up, yield, tear down with `ensure`" shape. Write your own the same way, so cleanup runs even if the block raises. Callbacks stored for later (event handlers, job hooks, validators) should be lambdas or `Method` objects, called with explicit arguments, so `return` and arity behave predictably.

Be careful about what a closure captures: a block stored in a long-lived object retains every local variable of its birth scope, a common source of memory retention. Use `&:sym` for simple projections, but prefer explicit blocks when the logic needs a name. Check `block_given?` or require a block and document it. If a method both yields and returns an enumerator without a block (`return to_enum(:each) unless block_given?`), see the enumerators lesson.

## Exercise

Write `with_timing(label)` that yields to its block, then prints `"#{label}: done"` even if the block raises (use `ensure`), and returns the block's value. Then write a lambda `validate = ->(n) { return :negative if n < 0; :ok }` and `p validate.call(-1)`. Finally, `p with_timing("sum") { [1, 2, 3].sum }`.

### Hint
`def with_timing(label); yield; ensure; puts "#{label}: done"; end` returns the block value because `ensure` does not change the method's return value unless it uses `return`.

### Check
Output has `:negative`, then `sum: done`, then `6`.
