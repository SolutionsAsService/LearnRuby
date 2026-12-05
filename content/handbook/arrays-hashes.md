---
id: arrays-hashes
title: Arrays and hashes
track: handbook
module: 1
summary: Ordered hashes, default values and default procs, shared-default traps, and hash key semantics.
related: [strings-symbols, blocks-iterators, enumerators]
refs:
  - [Ruby docs: Array, https://docs.ruby-lang.org/en/3.3/Array.html]
  - [Ruby docs: Hash, https://docs.ruby-lang.org/en/3.3/Hash.html]
  - [Ruby docs: Enumerable, https://docs.ruby-lang.org/en/3.3/Enumerable.html]
version: Ruby 3.3
---

## 01 — CONCEPT

`Array` and `Hash` are the two workhorse collections, and both are built into the syntax (`[]`, `{}`). Arrays are growable, heterogeneous and indexed from zero, with negative indexes counting from the end. Hashes are **insertion ordered**: iteration yields pairs in the order the keys were first added, and this is guaranteed by the language, so you can rely on it where Python-before-3.7 or JavaScript objects made you hesitate.

What is distinctive is how much behaviour sits in the methods: `Hash.new(0)` for counters, `Hash.new { |h, k| ... }` for lazily built values, `dig`, `fetch`, `tally`, `group_by`, `each_with_object`. Almost every one of these comes from `Enumerable`, which both classes include. The sharp edges are all about **object identity**: defaults and repeated elements are often the *same* object.

## 02 — IMPLEMENTATION

```ruby run
words = %w[apple avocado banana blueberry cherry apple]

counts = Hash.new(0)
words.each { |w| counts[w] += 1 }
p counts

by_letter = Hash.new { |hash, key| hash[key] = [] }
words.each { |w| by_letter[w[0]] << w }
p by_letter

p words.tally == counts
p words.group_by { |w| w.size }.keys
p counts.fetch("kiwi", 0)
p counts.dig("apple")

config = { db: { primary: { host: "localhost" } } }
p config.dig(:db, :primary, :host)
p config.dig(:db, :replica, :host)

first, *rest = words
p first, rest.length
p words[-1], words[1..2], words.first(2)
name = "Ann"
age = 30
p({ name:, age: })
```

1. `Hash.new(0)` returns `0` for missing keys, but does **not** store it, so `counts[w] += 1` is `counts[w] = counts[w] + 1`.
2. `Hash.new { |hash, key| hash[key] = [] }` is a *default proc*: it runs on a miss, and because it assigns into `hash`, each key gets its own array.
3. `tally` and `group_by` are the idiomatic ways to do the same counting and grouping; `fetch(key, default)` never stores.
4. `dig` walks nested structures and stops with `nil` at the first missing step, instead of raising `NoMethodError` on `nil`.
5. `first, *rest = words` is destructuring with a splat. `{ name:, age: }` is the shorthand `{ name: name, age: age }` (Ruby 3.1+).

Defaults are shared, not copied:

```ruby run
grid = Array.new(3, [])
grid[0] << :x
p grid

fixed = Array.new(3) { [] }
fixed[0] << :x
p fixed

h = Hash.new([])
h[:a] << 1
p h
p h[:b]
p h.size
```

`Array.new(3, [])` puts the same array in all three slots. `Hash.new([])` does the same for the default value: `h[:a] << 1` mutates the shared default and stores nothing, so `h` stays empty while *every* missing key now returns `[1]`. The block forms create a fresh object per call.

## 03 — INTERNAL MECHANICS

A Hash finds keys with `key.hash` (a hash code) and then `eql?`. `1` and `1.0` are `==` but not `eql?`, so they are different keys. String keys are special: `h["k"] = v` stores a **frozen copy** of an unfrozen string key, so later edits to your variable do not corrupt the table. Other mutable keys are not copied:

```ruby run
key = [1]
table = { key => :found }
key << 2
p table[key]
p table[[1]]
table.rehash
p table[key]
p table[[1, 2]]
```

Mutating the array changed its `hash`, so the entry sits in the wrong bucket until you call `rehash`. The practical rule: use immutable keys (symbols, integers, frozen strings, `Data` or `Struct` values).

Ordering comes from the hash remembering its entries in insertion order alongside the lookup table. Arrays hold references to objects in contiguous storage that grows as needed, so `<<` is cheap on average while `insert` in the middle has to move the elements after it. You cannot add a key to a hash while iterating over it (`can't add a new key into hash during iteration`), though you can update existing keys.

## 04 — COMMON MISTAKES

**`fetch` versus `[]`.** `h[:missing]` returns `nil`, which flows onward and fails far from the cause. `fetch` fails at the source:

```ruby run raises
settings = { timeout: 5 }
puts settings[:retries].inspect
puts settings.fetch(:retries)
```

`KeyError: key not found: :retries` names the key and the line. Use `fetch` for required options and `fetch(key) { default }` when the default is expensive to compute.

**Shared mutable defaults** (the `Array.new(3, [])` and `Hash.new([])` cases above) are the most common hash bug in Ruby. Rule: scalar default, use the argument form; anything mutable, use the block form.

**Mutating while iterating** an array (`each` plus `delete`) skips elements. Use `reject!`, `select!`, `delete_if`, or build a new array.

> **WARNING** `Hash#default=` and `Hash.new(obj)` store one object for all misses. If that object is mutable and you append to it, you are writing to global state that looks like a missing key.

## 05 — PRODUCTION APPLICATION

Parsed JSON and request params are nested hashes with string keys; `dig`, `fetch`, and `transform_keys(&:to_sym)` are the daily tools. In Rails, `params.require(:user).permit(...)` returns `ActionController::Parameters`, which wraps a hash, so know which one you hold. `Hash#to_h { |k, v| [..., ...] }`, `sum`, `sort_by`, `min_by`, `each_slice`, `partition` and `zip` handle most data reshaping without loops.

Prefer symbol keys for internal records and `Data.define`/`Struct` once a hash has a fixed shape: typos in a key become `NoMethodError` instead of silent `nil`. For caches, `Hash.new { |h, k| h[k] = expensive(k) }` is concise but unbounded and not thread-safe in the obvious way; wrap it in a `Mutex` or use a bounded cache. `compare_by_identity` makes a hash key on object identity, useful for memoising per object.

## Exercise

Given `orders = [{ user: "ann", total: 30 }, { user: "bob", total: 10 }, { user: "ann", total: 15 }]`, build a hash from user to the **sum** of their totals, using `Hash.new(0)` and `each`. Then build a second hash from user to an array of their totals using a default proc. Print both with `p`. Finally, show that asking for an unknown user on the first hash does not add a key (print `hash.size` before and after).

### Hint
For the second hash use `Hash.new { |h, k| h[k] = [] }`. Reading `h["zed"]` on the first hash returns `0` without storing it.

### Check
The first `p` prints `{"ann"=>45, "bob"=>10}` and the second `{"ann"=>[30, 15], "bob"=>[10]}`. The two size lines both print `2`.
