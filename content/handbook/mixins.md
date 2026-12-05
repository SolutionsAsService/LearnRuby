---
id: mixins
title: Mixins, Comparable and Enumerable
track: handbook
module: 2
summary: How include, prepend and extend change method lookup, and the contracts behind Comparable and Enumerable.
related: [classes-modules, enumerators, metaprogramming]
refs:
  - [Ruby docs: Module, https://docs.ruby-lang.org/en/3.3/Module.html]
  - [Ruby docs: Comparable, https://docs.ruby-lang.org/en/3.3/Comparable.html]
  - [Ruby docs: Enumerable, https://docs.ruby-lang.org/en/3.3/Enumerable.html]
version: Ruby 3.3
---

## 01 — CONCEPT

Ruby has single inheritance for classes and **mixins** for sharing behaviour: a module's methods are inserted into a class's method lookup chain. There are three ways in:

- `include M` puts `M` **after** the class in the chain (class methods win, `super` reaches the module).
- `prepend M` puts `M` **before** the class, so the module can wrap the class's own methods and call them with `super`.
- `extend M` includes `M` into an object's *singleton class*, which gives that object (often a class) the module's methods.

The two most valuable built-in mixins are contracts: implement `<=>` and `Comparable` gives you `<`, `<=`, `==`, `>`, `>=`, `between?` and `clamp`; implement `each` and `Enumerable` gives you `map`, `select`, `sort_by`, `min_by`, `reduce`, `each_slice`, `first`, `include?`, `lazy` and about fifty more.

## 02 — IMPLEMENTATION

```ruby run
module Loud
  def speak = super.upcase + "!"
end

module Polite
  def speak = "please, " + super
end

class Animal
  def speak = "hi"
end

class Dog < Animal
  include Polite
  prepend Loud

  def speak = "woof, " + super
end

puts Dog.new.speak
p Dog.ancestors.first(5)
p Dog.include?(Polite), Dog.new.is_a?(Loud), Loud === Dog.new
```

1. `prepend Loud` places `Loud` in front of `Dog`, so `Dog.new.speak` starts in `Loud#speak`; its `super` goes to `Dog#speak`.
2. `Dog#speak` calls `super`, which reaches the included `Polite#speak`, whose `super` reaches `Animal#speak`.
3. The result is built from the inside out: `"hi"`, then `"please, hi"`, then `"woof, please, hi"`, and finally `Loud` upper-cases it and adds `!`.
4. `ancestors` prints that exact order: `[Loud, Dog, Polite, Animal, Object]`, the lookup path. `is_a?` and `===` work with modules.

The `Comparable` contract:

```ruby run
class Version
  include Comparable
  attr_reader :parts

  def initialize(text) = @parts = text.split(".").map(&:to_i)

  def <=>(other)
    return nil unless other.is_a?(Version)

    parts <=> other.parts
  end

  def to_s = parts.join(".")
end

a = Version.new("1.2.10")
b = Version.new("1.10.0")
puts a < b
puts a == Version.new("1.2.10")
puts a.between?(Version.new("1.0"), b)
puts [b, a, Version.new("0.9")].sort.join(" ")
puts [a, b].max
puts Version.new("3.0").clamp(a, b)
p a == "1.2.10"
```

`<=>` returns a negative number, zero or positive number, or `nil` when the objects cannot be compared. `Comparable#==` uses it, and returns `false` rather than raising for incomparable types. Delegating to `Array#<=>` compares the numbers segment by segment, which is why `1.2.10 < 1.10.0` is true even though a string comparison would say otherwise.

The `Enumerable` contract:

```ruby run
class Playlist
  include Enumerable

  def initialize(*songs) = @songs = songs

  def each
    return enum_for(:each) unless block_given?

    @songs.each { |s| yield s }
    self
  end
end

list = Playlist.new("b-side", "anthem", "intro")
p list.sort
p list.map(&:size)
p list.min_by(&:size)
p list.first(2)
p list.include?("intro")
p list.each_slice(2).to_a
p list.each_with_index.to_a
p list.lazy.select { |s| s.size > 4 }.first(1)
p list.reduce(0) { |sum, s| sum + s.size }
```

Everything flows from `each`. Returning `enum_for(:each)` when there is no block is what lets `each_slice(2)` and `each_with_index` work without a block, and what `lazy` builds on.

## 03 — INTERNAL MECHANICS

Classes have a chain of "iclass" entries. `include M` inserts a proxy for `M` directly above the class; `prepend M` inserts it below the class's own method table, so lookup meets it first. `Class#ancestors` is simply that chain printed. If a module is already in the chain it is not added again, which resolves the diamond problem by linearisation: each module appears once and `super` visits each exactly once.

Since Ruby 3.0, including a module `B` into a module `A` that a class already includes also makes `B` visible to that class (`ancestors` shows `[C, A, B]`). `extend` works through the singleton class, so `extend M` on a class gives class methods. The `included(base)`, `extended(base)` and `prepended(base)` hooks run when a module is mixed in, which is how `included do ... end` in `ActiveSupport::Concern` and the `ClassMethods` pattern work.

Enumerable methods are written in terms of `each` (they call it with an internal block). `Comparable`'s `<`, `>` and friends call `<=>` and raise `ArgumentError` ("comparison of X with Y failed") when it returns `nil`.

## 04 — COMMON MISTAKES

**Including `Comparable` without a working `<=>`.**

```ruby run raises
class Money
  include Comparable
  attr_reader :cents, :currency

  def initialize(cents, currency)
    @cents = cents
    @currency = currency
  end

  def <=>(other)
    cents <=> other.cents if currency == other.currency
  end
end

puts Money.new(100, "USD") < Money.new(200, "USD")
puts Money.new(100, "USD") < Money.new(200, "EUR")
```

The method returns `nil` when currencies differ, so `<` raises `ArgumentError: comparison of Money with Money failed`. That is the correct signal, but your own `<=>` must return `nil` (and not raise) for unrelated types, or `==` will blow up too.

**Confusing `include` with `extend`.**

```ruby run
module Greeter
  def hello = "hello from #{self.class}"
end

class A
  include Greeter
end

class B
  extend Greeter
end

puts A.new.hello
puts B.hello
p A.respond_to?(:hello), B.respond_to?(:hello)
```

`include` adds instance methods; `extend` adds class-level ones. Mixing them up produces `NoMethodError` on the wrong receiver.

**Defining `map` or `size` yourself and forgetting laziness and return types.** `Enumerable#map` always returns an Array; if you need your own collection back, build it explicitly.

> **WARNING** Overriding `each` so that it does not yield, or yields more than one value inconsistently, breaks every Enumerable method built on top of it, often in subtle ways (`first`, `to_a` and `min` can disagree).

## 05 — PRODUCTION APPLICATION

Mixins are how Rails composes behaviour: `ActiveRecord::Base` is a stack of modules, and `ActiveSupport::Concern` (an `included` hook plus a `ClassMethods` module) is the standard idiom for model and controller concerns. Use `prepend` for decorators and instrumentation, because it wraps the original with `super`, unlike `alias_method` chains, which are fragile when several patches stack. Check `Klass.ancestors` and `Klass.instance_method(:x).owner` to find which module is answering.

Keep modules small and focused on one capability; large "concerns" that depend on the host class's private state are inheritance in disguise. Value objects should be `Comparable` and sortable, and collections should be `Enumerable` with `each` returning an enumerator, so callers get lazy and chained iteration free. Always define `<=>` to return `nil` for foreign types, and `hash`/`eql?` as well if instances are used as hash keys.

## Exercise

Create a module `Auditable` with a method `save` that calls `super` and then appends `"saved #{name}"` to a class-level log array. Create `class Record` with `attr_reader :name`, `initialize(name)`, and a `save` method returning `:ok`. Use `prepend Auditable` and put the log in `Record.log` (a class method). Call `Record.new("a").save` and `p` its return value, then `p` `Record.log` and `Record.ancestors.first(2)`.

### Hint
In `Auditable#save`, call `result = super`, then `self.class.log << "saved #{name}"`, then return `result`. With `include`, `Auditable#save` would never run because `Record#save` is found first.

### Check
Printing each with `p`, the output is `:ok`, then `["saved a"]`, then `[Auditable, Record]`.
