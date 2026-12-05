---
id: methods
title: Methods and arguments
track: handbook
module: 1
summary: Positional, optional, keyword and block parameters, argument forwarding with `...`, visibility, and the Ruby 3 keyword split.
related: [blocks-iterators, classes-modules, metaprogramming]
refs:
  - [Ruby docs: Methods, https://docs.ruby-lang.org/en/3.3/syntax/methods_rdoc.html]
  - [Ruby docs: Calling Methods, https://docs.ruby-lang.org/en/3.3/syntax/calling_methods_rdoc.html]
  - [Ruby docs: Method, https://docs.ruby-lang.org/en/3.3/Method.html]
version: Ruby 3.3
---

## 01 — CONCEPT

A method returns the value of its last expression; `return` is only needed for early exits. Parentheses on calls are optional, which is what makes DSLs like `validates :name, presence: true` read naturally, and `?` / `!` suffixes are naming conventions (predicate; "dangerous or in-place version"), not syntax.

Parameters come in several kinds that can be combined in a fixed order: required, optional (with defaults), a splat `*rest`, post-required, keywords (required `k:` or optional `k: 1`), `**opts`, and `&block`. Since **Ruby 3.0** positional and keyword arguments are strictly separate: a trailing hash is no longer silently converted to keywords. This is the change that broke much Ruby 2 code and the one you must know when reading older material.

Methods are not objects until you ask. `obj.method(:name)` gives a `Method` you can inspect, pass around and `unbind`. Everything at the top level of a script is a private method on `Object`.

## 02 — IMPLEMENTATION

```ruby run
def report(title, level = :info, *tags, owner:, retries: 3, **extra, &on_done)
  [title, level, tags, owner, retries, extra, block_given?]
end

p method(:report).parameters
p report("deploy", owner: "ops")
p report("deploy", :warn, "a", "b", owner: "ops", retries: 1, region: "eu") { }
```

1. `title` is required; `level = :info` is optional; `*tags` collects any further positional arguments.
2. `owner:` is a required keyword, `retries: 3` an optional one, and `**extra` collects unknown keywords. `&on_done` captures a block as a `Proc`.
3. `parameters` reports each parameter's kind (`:req`, `:opt`, `:rest`, `:keyreq`, `:key`, `:keyrest`, `:block`).
4. Optional parameters fill in left to right; `*tags` only receives what is left over, and with `report("deploy", owner: "ops")` the keywords never turn into positional arguments.

Forwarding every argument without listing them:

```ruby run
def target(a, b = 2, *rest, k: 0, &blk)
  "a=#{a} b=#{b} rest=#{rest} k=#{k} blk=#{blk ? blk.call : :none}"
end

def forward_all(...) = target(...)
def forward_anon(*, **, &) = target(*, **, &)
def forward_lead(first, ...) = target(first.upcase, ...)

puts forward_all("x", 5, 6, k: 1) { :given }
puts forward_anon("y", k: 9)
puts forward_lead("z", 7)
```

`(...)` forwards positional, keyword and block arguments (Ruby 2.7+, with leading arguments since 3.0). The anonymous `*`, `**` and `&` forms let you forward just one kind without naming it (`&` since 3.1, `*` and `**` since 3.2). Both are the modern replacement for `def m(*args, &block) = other(*args, &block)`.

Defaults are evaluated **on each call**, in order, and may use earlier parameters:

```ruby run
def add(item, list = [], sorted: list.empty?)
  list << item
  [list, sorted]
end

p add(1)
p add(2)
shared = []
p add(3, shared)
p add(4, shared)
```

Unlike Python, the `[]` default is a fresh array every call, so the first two calls do not interfere. Calls three and four share the array only because the caller passed it. The default for `sorted:` reads the earlier parameter `list`, which shows that defaults run at call time (so `sorted` is `true` whenever the list was empty on entry).

## 03 — INTERNAL MECHANICS

At a call site the interpreter builds a call description: the receiver, method id, count of positional arguments, the keyword names, and a block. Dispatch looks the method up on the receiver's class and its ancestors (cached per call site), then the callee binds arguments to parameters.

In Ruby 3, keywords are only keywords when passed as `k: v`, or as `**hash`. A method that takes no keywords treats `k: v` as a final positional Hash (for compatibility), but a method that takes keywords does **not** accept a positional Hash as keywords. Errors say exactly what is wrong: `wrong number of arguments (given 1, expected 0; required keyword: a)`, `missing keyword: :b`, `unknown keyword: :c`.

Visibility is checked at call time: `private` methods can be called only with an implicit receiver (`foo`, or `self.foo` since 2.7); `protected` ones only from within instances of the same class family; `public` ones from anywhere. `private def x` makes one method private; a bare `private` affects the methods that follow. Visibility is about message sends, not secrecy: `send` bypasses it, `public_send` respects it.

## 04 — COMMON MISTAKES

**Passing a hash where keywords are expected.**

```ruby run raises
def create_user(name:, admin: false)
  "#{name} admin=#{admin}"
end

opts = { name: "ann" }
puts create_user(**opts)
puts create_user(opts)
```

`**opts` works; `opts` alone raises `ArgumentError`. This is the Ruby 3.0 keyword separation: convert explicitly with `**`.

**Calling a private method with an explicit receiver.**

```ruby run
class Vault
  def open_with(code) = check(code) ? "open" : "closed"

  private

  def check(code) = code == 42
end

v = Vault.new
puts v.open_with(42)
begin
  v.check(42)
rescue NoMethodError => e
  puts e.class
  puts e.name.inspect
end
puts v.send(:check, 42)
```

`NoMethodError` is raised even though the method exists, because it is private. `send` bypasses visibility, which is exactly why it is a smell outside of tests and metaprogramming.

**Swallowing arguments with `*args`.** A wrapper `def m(*args) = other(*args)` drops keywords and blocks' fidelity unless you also forward `**kwargs` and `&blk`; `...` avoids the problem.

> **WARNING** Methods that return `nil` on the failure path (`save` versus `save!`, `find_by` versus `find`) make "forgot to check" a silent bug. Follow the bang convention: the `!` version raises.

## 05 — PRODUCTION APPLICATION

Public APIs in production Ruby use keyword arguments for anything beyond one or two obvious positionals: `Mailer.deliver(to:, subject:, retries: 3)` reads at the call site and adds options without breaking callers. Required keywords turn "forgot an option" into an immediate `ArgumentError`. Keep optional positional arguments rare, because two defaults make calls ambiguous.

Wrappers, decorators and delegators use `(...)`, or `*` / `**` / `&` anonymous forwarding, to stay transparent as the target signature evolves. Check `method(:x).arity` and `.parameters` when generating docs or adapters; `Method#owner` and `#source_location` answer "where is this defined?" in a large codebase. Use `private` generously (`private def helper`), keep public surfaces small, and avoid `send` on user-supplied names.

## Exercise

Write `fetch_page(url, retries: 2, timeout: 5, **headers, &on_retry)` that returns a hash `{ url:, retries:, timeout:, headers:, retried: }`, where `retried` is how many times the block was called. Simulate retries by calling `on_retry.call(n)` for `n` in `1..retries` if a block is given. Then write `traced_fetch(...)` that prints `"fetching"` and forwards everything with `...`. Call `traced_fetch("http://x", timeout: 1, accept: "json") { |n| n }` and `p` the result.

### Hint
Collect results with `retried = 0`, then `retries.times { |i| on_retry&.call(i + 1); retried += 1 if on_retry }`. `traced_fetch(...)` is `puts "fetching"; fetch_page(...)`.

### Check
Output is `fetching` followed by `{:url=>"http://x", :retries=>2, :timeout=>1, :headers=>{:accept=>"json"}, :retried=>2}` (Ruby 3.3 `inspect` style).
