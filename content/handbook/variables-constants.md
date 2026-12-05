---
id: variables-constants
title: Variables and constants
track: handbook
module: 1
summary: How Ruby scopes local variables, why constants only warn when reassigned, and what freeze does and does not protect.
related: [strings-symbols, methods, classes-modules]
refs:
  - [Ruby docs: Assignment, https://docs.ruby-lang.org/en/3.3/syntax/assignment_rdoc.html]
  - [Ruby docs: Modules and Classes (constant lookup), https://docs.ruby-lang.org/en/3.3/syntax/modules_and_classes_rdoc.html]
  - [Ruby docs: Object#freeze, https://docs.ruby-lang.org/en/3.3/Object.html#method-i-freeze]
version: Ruby 3.3
---

## 01 — CONCEPT

Ruby has no variable declarations. The first assignment to a bare name creates a **local variable**, and the name is dynamically typed: it can point at an Integer now and a String later. A variable is only a label for an object; assignment never copies.

The sigil decides the kind of name, not a keyword. `count` is local, `@count` is an instance variable, `$count` is global, and `Count` (first letter uppercase) is a **constant**. Constants are the surprise for people coming from `final`/`const` languages: Ruby does not forbid reassigning one. It prints a warning and carries on. What makes a constant a constant is its lookup rules, namespaced under classes and modules, and the convention that you do not reassign it. Immutability is a separate property of the *object*, obtained with `freeze`.

Local scope is also stricter than in most languages. `def`, `class` and `module` each start a fresh scope that cannot see the surrounding locals (a "scope gate"). Blocks do not gate: they close over the surrounding variables.

## 02 — IMPLEMENTATION

```ruby run
def Warning.warn(msg, category: nil) = print(msg.gsub(/\S+\.rb/, "main.rb"))

MAX_RETRIES = 3
MAX_RETRIES = 5
puts MAX_RETRIES

ALLOWED = %w[GET POST]
ALLOWED << "DELETE"
puts ALLOWED.inspect
puts ALLOWED.frozen?
```

1. Line 1 redirects interpreter warnings to stdout (and hides the script path) so the output block can show them. You would not normally do this.
2. `MAX_RETRIES = 5` on line 4 is legal. The interpreter emits `already initialized constant` plus a pointer to the previous definition, and the new value wins.
3. `ALLOWED << "DELETE"` mutates the array the constant points to. No warning, no error: the constant still names the same object.
4. `frozen?` is `false`, which is why the constant is not protected. `ALLOWED = %w[GET POST].freeze` is the usual fix.

Constant lookup is **lexical first, then through the ancestors** of the enclosing class, then `Object`:

```ruby run
LEVEL = "top"

module Outer
  LEVEL = "outer"

  class Inner
    def nested = LEVEL
  end
end

class Outer::Inner
  def compact = LEVEL
end

inner = Outer::Inner.new
puts inner.nested
puts inner.compact
p Module.nesting
```

`nested` is written inside `module Outer`, so `Outer::LEVEL` is in its lexical scope. `compact` is reopened with the compact `class Outer::Inner` form, which opens only `Outer::Inner` and not `Outer`, so lookup skips `Outer` and falls through to `Object::LEVEL`. `Module.nesting` at top level is empty. This difference is a classic source of "why did it find the wrong constant" bugs.

Scope gates versus blocks:

```ruby run
rate = 0.2

add_tax = ->(price) { price * (1 + rate) }
puts add_tax.call(100)

[1, 2].each { |n| rate += n * 0.1 }
puts rate.round(2)

x = 10
p defined?(x), defined?(y), defined?(puts), defined?(String)
```

The lambda and the `each` block both see and even modify `rate`. `defined?` returns a description string or `nil` without raising.

## 03 — INTERNAL MECHANICS

Local variables are resolved at **parse time**. The parser decides that `y = 1` introduces a local slot in the current scope, and every later bare `y` in that scope is a slot read, not a method call. That is why `x = x` is legal and yields `nil`: the slot exists the moment the parser has seen the assignment, before it runs.

Constants live in a table on each class or module. A reference such as `LEVEL` walks the lexical chain (`Module.nesting`), then the ancestors of the innermost class (`cref`), then `Object`. Because the lookup depends on *where the code is written*, not on `self`, you cannot assign a constant inside a method body: `def f; X = 1; end` is a `SyntaxError` ("dynamic constant assignment"), since the method could run many times and each run would redefine it. Use `const_set` when you really need it.

`freeze` flips a flag on one object. It is shallow: the array is frozen, its strings are not. Frozen objects raise `FrozenError` on mutation, and the check happens inside each mutating method, not in the assignment operator.

## 04 — COMMON MISTAKES

**Expecting a method to see a local from outside.**

```ruby run raises
timeout = 30

def connect
  puts "connecting with #{timeout}s"
end

connect
```

`def` is a scope gate, so `timeout` is unknown inside `connect` and the call fails with `NameError`. Pass it as an argument, or store it in a constant (`TIMEOUT`) or an instance variable if it really is shared state.

**Assuming `freeze` is deep, or that a constant is immutable.**

```ruby run raises
ROLES = %w[admin editor].freeze

puts ROLES.frozen?
puts ROLES.first.frozen?
ROLES.first << "!"
puts ROLES.inspect
ROLES << "guest"
```

The array is frozen, yet its first string is still mutable, so the `<<` on `ROLES.first` succeeds. Only the final `ROLES << "guest"` raises `FrozenError`. For a genuinely immutable table use `ROLES = %w[admin editor].map(&:freeze).freeze`, or `# frozen_string_literal: true` so literals are frozen already.

> **WARNING** Reassigning a constant is only a warning, so it can pass code review and CI unnoticed. In a long-lived process, `CONFIG = ...` evaluated twice (for instance by a reloaded file) silently swaps the value other code already captured.

## 05 — PRODUCTION APPLICATION

In real codebases constants hold lookup tables, regexes, allowed values, and default options. Treat them as read-only: freeze the object (and its contents) at the definition, which also makes sharing across threads safe. RuboCop's `Style/MutableConstant` flags unfrozen array and hash literals for this reason.

Code reloading matters in Rails: in development, Zeitwerk removes and re-defines constants, so a constant is a name that can legitimately be re-created. Do not stash state in a constant of a reloadable class and expect it to persist. Never write to a constant at runtime to "set a flag"; use configuration objects.

Run with `ruby -w` in CI so the `already initialized constant` warning is visible, and treat it as a failure. Check lexical lookup carefully when you use the compact `class A::B` form: it is a common cause of the wrong constant resolving or an unexpected `NameError`.

## Exercise

Write a `Config` section for a script: a constant `DEFAULTS` holding `{ "host" => "localhost", "ports" => [80, 443] }` that is deeply frozen (the hash, the strings, and the array). Then write a method `describe` that returns `"localhost:80,443"` built from `DEFAULTS` (remember `def` cannot see locals, but it can see constants). Finally, show that `DEFAULTS["ports"] << 8080` raises `FrozenError`, by rescuing it and printing the exception class.

### Hint
Freeze the inner array and strings first, then the hash: `{ "host" => "localhost".freeze, "ports" => [80, 443].freeze }.freeze`. `Array#join(",")` builds the port list.

### Check
Output is exactly two lines: `localhost:80,443` and `FrozenError`.
