---
id: metaprogramming
title: Metaprogramming
track: handbook
module: 3
summary: Defining and intercepting methods at runtime with define_method, method_missing, send, instance_variable_get and Module#prepend, and the hooks Ruby calls when classes change.
related: [classes-modules, mixins, methods, blocks-iterators]
refs:
  - [Ruby docs: Module (define_method, prepend), https://docs.ruby-lang.org/en/3.3/Module.html]
  - [Ruby docs: BasicObject#method_missing, https://docs.ruby-lang.org/en/3.3/BasicObject.html#method-i-method_missing]
  - [Ruby docs: Object (send, public_send, respond_to_missing?), https://docs.ruby-lang.org/en/3.3/Object.html]
  - [Ruby docs: Kernel, https://docs.ruby-lang.org/en/3.3/Kernel.html]
version: Ruby 3.3
---

## 01 — CONCEPT

In Ruby, classes are ordinary objects that are still open while the program runs. A method call is a message send resolved at runtime against the receiver's ancestor chain, and you can add, wrap, remove or intercept methods, read and write instance variables, and react when a class is subclassed or a module is mixed in. That is metaprogramming: code that writes or reshapes code.

It is how Rails builds `has_many` accessors, how RSpec builds `describe`, and how `attr_accessor` itself works (it is a plain method that defines other methods). The price is that generated code is harder to grep, debug and statically analyse. The rule of thumb: use the simplest tool that does the job (`define_method` before `method_missing`, `public_send` before `send`), and give the result an honest interface (`respond_to?`, readable backtraces).

## 02 — IMPLEMENTATION

```ruby run
class Config
  SETTINGS = %i[host port].freeze

  def initialize(**opts)
    opts.each { |k, v| instance_variable_set("@#{k}", v) }
  end

  SETTINGS.each do |name|
    define_method(name) { instance_variable_get("@#{name}") }
    define_method("#{name}?") { !instance_variable_get("@#{name}").nil? }
  end

  private

  def secret = "hidden"
end

c = Config.new(host: "example.test", port: 8080)
p c.host, c.port?, c.instance_variables
p c.send(:secret)
p c.public_send(:host)
p Config.instance_methods(false).sort
p c.respond_to?(:secret), c.respond_to?(:secret, true)
```

1. `instance_variable_set("@#{k}", v)` creates instance variables named from data. The `@` prefix is mandatory in the name.
2. `SETTINGS.each do |name| define_method(name) { ... }` defines `host` and `port` as real methods at class-definition time. The block is a closure, so it captures `name`.
3. `define_method("#{name}?")` shows that names can be built from strings or symbols.
4. `send(:secret)` calls a private method; `public_send(:host)` respects visibility.
5. `respond_to?(:secret)` is `false` for private methods unless you pass `true` as second argument.

Next, `method_missing`, which runs when no method matches. A well-behaved one forwards unknown messages with `super` and is paired with `respond_to_missing?`, so `respond_to?` and `method` agree with reality.

```ruby run
class Recorder
  def initialize(target)
    @target = target
    @log = []
  end
  attr_reader :log

  def method_missing(name, *args, &block)
    if @target.respond_to?(name)
      @log << name
      @target.public_send(name, *args, &block)
    else
      super
    end
  end

  def respond_to_missing?(name, include_private = false)
    @target.respond_to?(name, include_private) || super
  end
end

class Sloppy
  def method_missing(name, *args) = name == :hello ? "hi" : nil
end

r = Recorder.new([3, 1, 2])
p r.sort, r.size
p r.log
p r.respond_to?(:sort), r.respond_to?(:nope)
p r.method(:first).call

s = Sloppy.new
p s.hello, s.respond_to?(:hello)
p s.anything_at_all
```

`Sloppy` shows what to avoid: `respond_to?(:hello)` is `false` although the call works, and every typo silently returns `nil`.

## 03 — INTERNAL MECHANICS

Method lookup walks the receiver's singleton class, then its class and the modules in its ancestor chain (`Class#ancestors`), and falls through to `method_missing` if nothing matches. `Module#prepend` inserts a module *before* the class in that chain, so its methods run first and can call `super` to reach the original; `include` inserts it *after* the class. That makes `prepend` the clean way to wrap an existing method without alias tricks.

Ruby also calls hook methods you can override: `Module#included`, `extended`, `prepended`, `Class#inherited`, and `method_added`. They run at the moment the event happens, which is how DSLs like `acts_as_x` register themselves.

```ruby run
module Loud
  def self.prepended(base)
    puts "Loud prepended to #{base}"
  end

  def greet(name) = super.upcase + "!"
end

class Greeter
  def greet(name) = "hello #{name}"

  def self.method_added(m)
    puts "method added: #{m}"
  end

  def later; end
end

Greeter.prepend(Loud)
p Greeter.new.greet("ada")
p Greeter.ancestors.first(2)

class Base
  def self.inherited(sub)
    (@subclasses ||= []) << sub.name
    super
  end
  def self.subclasses_named = @subclasses
end
class A < Base; end
class B < Base; end
p Base.subclasses_named
```

`send` and `public_send` are simply message sends with a computed name; `define_method` adds an entry to the class's method table. Defining methods by `define_method` is fine for speed, but each call goes through a block, so it can be somewhat slower than a method written with `def`; I did not measure it.

## 04 — COMMON MISTAKES

**Using `send` on untrusted input.** `send` ignores visibility and can call `exit`, `system` or any private method. Use `public_send` (shown below: it refuses the private method) and check the name against an allow-list. With `send` the same call would succeed.

```ruby run raises
class Account
  def balance = 100
  private def delete_everything = :boom
end

action = "delete_everything"          # imagine this came from a request
Account.new.public_send(action)
```

> **WARNING** `object.send(params[:action])` is a classic remote-code-execution bug. Never pass user input to `send`, `constantize` or `instance_variable_get` without an allow-list.

**`method_missing` without `respond_to_missing?`** (shown in the second block). `respond_to?` lies, `method(:x)` raises `NameError`, and libraries that probe with `respond_to?` skip your object. Also always call `super` for names you do not handle, otherwise typos disappear.

**Metaprogramming where `def` would do.** Generated methods have no source location you can read, so backtraces and `grep` lose them. Prefer plain `def`, and reach for `define_method` only when the set of methods really comes from data.

## 05 — PRODUCTION APPLICATION

Production Ruby is full of this: Active Record builds attribute readers from the schema, `delegate` generates forwarding methods, and decorators (`Module#prepend`) add instrumentation, as APM agents do to HTTP clients. Good practice: define methods eagerly with `define_method` or `class_eval` with a string and `__FILE__, __LINE__` for readable backtraces, rather than defining them lazily in `method_missing`, which is slower and hides the API.

Review checklist: every `method_missing` has a matching `respond_to_missing?` and a `super` fallback; every dynamic dispatch of external input has an allow-list; monkey patches use `prepend` with a module (named, searchable) instead of reopening a core class and aliasing; hooks like `inherited` call `super`. Refinements exist to scope a patch lexically; prefer them to global core patches. Document generated methods in comments or YARD (`@!method`), since tooling cannot see them.

## Exercise

Write a module `Trackable` with a class method `track(*names)` that, for each name, prepends a wrapper so every call to that method appends `[name, args]` to a class-level `calls` array before calling the original method. Apply it to a class with `add(a, b)` and show the log after two calls.

### Hint
Build an anonymous `Module.new` per `track` call, `define_method(name) { |*args, &blk| ...; super(*args, &blk) }` inside it, and `prepend` it. `super` inside `define_method` needs explicit arguments.

### Check
Prints `[[:add, [1, 2]], [:add, [3, 4]]]` and the sums `3` and `7`.

```ruby run
module Trackable
  def self.extended(base)
    base.instance_variable_set(:@calls, [])
    base.singleton_class.send(:attr_reader, :calls)
  end

  def track(*names)
    log = @calls
    wrapper = Module.new do
      names.each do |name|
        define_method(name) do |*args, &blk|
          log << [name, args]
          super(*args, &blk)
        end
      end
    end
    prepend wrapper
  end
end

class Calc
  extend Trackable
  def add(a, b) = a + b
  track :add
end

c = Calc.new
p c.add(1, 2)
p c.add(3, 4)
p Calc.calls
```
