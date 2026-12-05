---
id: strings-symbols
title: Strings and symbols
track: handbook
module: 1
summary: Mutable strings, the frozen string literal comment, interned symbols, and the byte versus character distinction.
related: [variables-constants, arrays-hashes, performance]
refs:
  - [Ruby docs: String, https://docs.ruby-lang.org/en/3.3/String.html]
  - [Ruby docs: Symbol, https://docs.ruby-lang.org/en/3.3/Symbol.html]
  - [Ruby docs: Encoding, https://docs.ruby-lang.org/en/3.3/Encoding.html]
version: Ruby 3.3 ; chilled string literals are Ruby 3.4+
---

## 01 — CONCEPT

A Ruby `String` is a **mutable** sequence of bytes tagged with an encoding (UTF-8 by default for source files). Mutable is the key difference from Java, Python or JavaScript: `<<`, `gsub!`, `upcase!` and friends change the object in place, so two variables holding the same string see each other's edits.

A `Symbol` is an immutable, interned name: `:status` is always the same object, with no mutation methods and a fast identity comparison. Use symbols for identifiers that the program defines itself (hash keys, method names, option flags, states) and strings for text that comes from or goes to the outside world. Symbols are not "lightweight strings": converting between them is explicit (`to_s`, `to_sym`).

Mutability is why the magic comment `# frozen_string_literal: true` exists. With it, every string literal in the file is frozen, which prevents accidental mutation and lets identical literals share one object.

## 02 — IMPLEMENTATION

```ruby run
# frozen_string_literal: true

a = "ready"
b = "ready"
puts a.equal?(b)
puts a.frozen?

c = +"ready"
c << "!"
puts c
puts "ready".dup.frozen?

puts :ready.equal?(:ready)
puts %w[a b].map(&:upcase).inspect
puts %i[a b c].inspect
puts "ready".to_sym.inspect
```

1. The first line is the magic comment. It must be in the first comment section of the file and applies only to that file.
2. `a.equal?(b)` is `true` because, with the comment, identical literals are deduplicated into one frozen object (`equal?` compares identity, `==` compares content).
3. `+"ready"` is unary plus: it returns the string itself if unfrozen, otherwise an unfrozen copy. `c << "!"` then mutates that copy. `-str` is the reverse, returning a frozen, deduplicated string.
4. `:ready.equal?(:ready)` is `true` with or without the comment: symbols are always unique.
5. `&:upcase` turns the symbol into a block that calls that method on each element (`Symbol#to_proc`). The last two lines show symbol-array literals and `to_sym`.

Aliasing is what mutability means in practice:

```ruby run
name = "ruby"
alias_name = name
alias_name << "!"
puts name

copy = name.dup
copy << "?"
puts name
puts copy

puts "5" + 5.to_s
puts "5" * 3
puts "total: #{1 + 2} items"

begin
  "5" + 5
rescue TypeError => e
  puts e.message
end
```

`name` changed because `alias_name` is the *same object*. `dup` makes a shallow copy. Ruby never coerces numbers into strings implicitly, so `"5" + 5` is a `TypeError`; interpolation (`#{}`) calls `to_s` for you.

Characters versus bytes:

```ruby run
s = "héllo, 世界"
puts s.length
puts s.bytesize
puts s.encoding
puts s.reverse
puts s.bytes.first(3).inspect
puts s.byteslice(0, 2).valid_encoding?
puts s.unpack("U*").first(3).inspect
```

`length` counts characters (code points), `bytesize` counts bytes. `byteslice(0, 2)` cuts through the two-byte `é`, so the result is not valid UTF-8. Anything that touches binary data, network buffers or fixed-width formats should use `bytesize`/`byteslice`, not `length`/`[]`.

## 03 — INTERNAL MECHANICS

A string object holds a byte buffer, a length, and an encoding reference. Because the encoding is per object, two strings with incompatible encodings can raise `Encoding::CompatibilityError` when concatenated.

A symbol is an entry in the interpreter's symbol table, held by an ID. Symbols created dynamically (`"abc#{x}".to_sym`) are garbage collected when unreferenced, which has been true since Ruby 2.2, so converting user input into symbols is no longer a memory-exhaustion vector the way it once was. The convention of keeping untrusted text as strings is still worthwhile.

**Ruby 3.4+** adds *chilled* string literals: without the magic comment, a literal is still mutable, but mutating it emits a deprecation warning when warnings are enabled, a step towards frozen-by-default. In Ruby 3.3 (this site) an unflagged literal is simply mutable and creates a new object each evaluation.

## 04 — COMMON MISTAKES

**Mutating a frozen literal.**

```ruby run raises
# frozen_string_literal: true

def label(id)
  prefix = "user-"
  prefix << id.to_s
end

puts label(7)
```

The literal `"user-"` is frozen, so `<<` raises `FrozenError`. Build a new string instead (`"user-#{id}"`, or `prefix + id.to_s`), or start from `+"user-"` / `String.new("user-")`.

**Mutating an argument you did not create.** `def shout(s) = s.upcase!` changes the caller's string and returns `nil` when nothing changed. Prefer the non-bang methods and let the caller decide.

**Using strings where symbols are expected, and vice versa.**

```ruby run
options = { "mode" => "fast", verbose: true }
puts options[:mode].inspect
puts options["mode"]
puts :mode == "mode"
puts :mode.to_s == "mode"
puts options.transform_keys(&:to_sym)[:mode]
```

`:mode` and `"mode"` are different keys and never `==`. JSON and params parsing yield string keys; your own code often wants symbols, so convert once at the boundary.

> **WARNING** `s.length` counts characters, not bytes. Using it for HTTP `Content-Length` or database column limits measured in bytes gives the wrong number as soon as non-ASCII text appears.

## 05 — PRODUCTION APPLICATION

Most production Ruby projects put `# frozen_string_literal: true` at the top of every file (RuboCop's `Style/FrozenStringLiteralComment` enforces it). It cuts allocations and catches mutation bugs, at the price of a few `+""` or `String.new` calls for buffers. Build large strings with `<<` onto one `String.new` buffer or with `Array#join`, not repeated `+`, which allocates a new string every time.

Symbols belong to code-controlled vocabularies: `status: :paid`, `enum` values, option keys. Text from requests stays a string until validated against an allow-list. Watch encodings at I/O boundaries: set `Encoding.default_external` explicitly, call `valid_encoding?`/`scrub` on untrusted input, and use `force_encoding("BINARY")` for raw bytes.

## Exercise

Write `slugify(title)` that lower-cases, replaces every run of non-alphanumeric characters with one `-`, and strips leading/trailing `-`. The file starts with `# frozen_string_literal: true`, and your method must not mutate its argument. Print `slugify("  Hello, Ruby World!  ")`, then print `"Ünï".length` and `"Ünï".bytesize` to show they differ.

### Hint
`downcase`, `gsub(/[^a-z0-9]+/, "-")`, and `gsub(/\A-|-\z/, "")` are enough. Use the non-bang forms so a frozen argument works. `"Ünï"` has 3 characters but each accented letter takes two bytes.

### Check
The first line printed is `hello-ruby-world`. The next two lines print `3` and `5`.
