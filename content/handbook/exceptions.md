---
id: exceptions
title: Exceptions
track: handbook
module: 2
summary: Ruby's exception hierarchy, rescue/else/ensure/retry, re-raising with cause, and how to design your own error classes.
related: [methods, blocks-iterators, classes-modules, enumerators]
refs:
  - [Ruby docs: Exception, https://docs.ruby-lang.org/en/3.3/Exception.html]
  - [Ruby docs: Exceptions (syntax), https://docs.ruby-lang.org/en/3.3/syntax/exceptions_rdoc.html]
  - [Ruby docs: Kernel#raise, https://docs.ruby-lang.org/en/3.3/Kernel.html#method-i-raise]
version: Ruby 3.3
---

## 01 — CONCEPT

Ruby reports failure by raising an exception, an instance of a class that descends from `Exception`. Control unwinds the call stack until a matching `rescue` is found; `ensure` clauses run on the way out. There are no checked exceptions: nothing in a method signature says what it may raise.

The hierarchy matters more than in most languages because `rescue` with no class means `rescue StandardError`, not "everything". Errors you are expected to handle (`ArgumentError`, `TypeError`, `KeyError`, `IOError`, `RuntimeError`, ...) live under `StandardError`. Conditions the program usually should not swallow (`NoMemoryError`, `SystemExit`, `Interrupt`, `SignalException`, `ScriptError` such as `LoadError`) sit beside it under `Exception`. Rescuing `Exception` therefore also catches Ctrl-C and `exit`, which is almost always a bug.

```ruby run
[ZeroDivisionError, KeyError, NoMethodError, Interrupt, SystemExit, LoadError].each do |k|
  chain = [k]
  chain << chain.last.superclass until chain.last == Exception
  puts chain.join(" < ")
end
```

## 02 — IMPLEMENTATION

A realistic shape: a small domain error hierarchy, a retrying fetch, and error wrapping that preserves the original failure.

```ruby run
class AppError < StandardError; end

class RemoteError < AppError
  attr_reader :attempts

  def initialize(msg = "remote call failed", attempts: nil)
    super(msg)
    @attempts = attempts
  end
end

$calls = 0
def flaky
  $calls += 1
  raise IOError, "timeout" if $calls < 3
  "payload"
end

def fetch_with_retry(max: 5)
  tries = 0
  begin
    tries += 1
    flaky
  rescue IOError => e
    puts "attempt #{tries} failed: #{e.message}"
    retry if tries < max
    raise RemoteError.new(attempts: tries)
  else
    puts "no error on attempt #{tries}"
  ensure
    puts "cleanup after #{tries} attempt(s)"
  end
end

fetch_with_retry

def parse(text)
  Integer(text)
rescue ArgumentError => e
  raise AppError, "bad config value"   # cause is set automatically
end

begin
  parse("abc")
rescue AppError => e
  puts "#{e.class}: #{e.message}"
  puts "cause: #{e.cause.class}: #{e.cause.message}"
end
```

1. `class AppError < StandardError` is the root of your library's errors; callers can `rescue AppError` to catch everything you raise and nothing else.
2. `RemoteError#initialize` calls `super(msg)` so `message` still works, and adds a keyword with extra data.
3. `retry` inside `rescue` re-runs the whole `begin` body. The counter lives outside `begin` so it survives.
4. `else` runs only when the body raised nothing, and `ensure` runs in every case. Here the third attempt succeeds, so both `else` and `ensure` print.
5. In `parse`, raising a new exception inside a `rescue` sets `cause` to the exception being handled, so the original `ArgumentError` is not lost.

## 03 — INTERNAL MECHANICS

`raise` builds an exception (`Klass.new(msg)` or `Klass.exception(msg)`), captures the backtrace, and sets `$!`. `rescue Foo` matches with `Foo === exception`, so a module included in an exception class works as a tag, and any object responding to `===` is accepted. Clauses are tried top to bottom and the first match wins, so list specific classes before general ones.

`ensure` always runs, including when the body uses `return`, `break`, or `throw`. A `return` inside `ensure` silently discards a pending exception, so avoid it. `exit` raises `SystemExit`, which is why `ensure` blocks still run when a script exits.

`raise` with no arguments inside a `rescue` re-raises the current exception unchanged. `raise Klass, "msg", cause: nil` suppresses the automatic cause. `Exception#full_message`, `backtrace` and `detailed_message` format reports; `retry` is only legal inside `rescue`.

## 04 — COMMON MISTAKES

**Rescuing `Exception`.** It catches `SystemExit` and `Interrupt`, so `exit` and Ctrl-C stop working as intended.

```ruby run
begin
  begin
    exit 3
  rescue Exception => e
    puts "swallowed #{e.class} (status #{e.status})"
  end
  puts "the script kept running; exit was swallowed"
end
```

> **WARNING** A bare `rescue Exception` also hides `NoMemoryError` and `SignalException`. Rescue `StandardError` (the default) or a specific class.

**Raising something that is not an exception class.** Ruby refuses with a `TypeError`.

```ruby run raises
class NotAnError; end
raise NotAnError, "boom"
```

**Order of rescue clauses.** A broad class listed first shadows the specific one below it: with `rescue StandardError` above `rescue KeyError`, a `KeyError` is always handled by the first clause. List specific classes first.

## 05 — PRODUCTION APPLICATION

Define one base class per library or service and subclass it per failure mode, so callers choose their granularity. Put machine-readable data (status codes, retryable flags) in attributes, not in the message string. Wrap lower-level errors in your own class with `raise` inside `rescue`, which keeps `cause` for log readers.

Retry carefully: cap attempts, retry only errors you know are transient, add backoff (`sleep`) in real code, and make the operation idempotent. `ensure` is for releasing resources, but most resources already have block forms (`File.open { }`) that do this for you. Error trackers group by class and backtrace, so avoid raising bare `RuntimeError` with dynamic text. In Rails, `rescue_from` maps exception classes to HTTP responses and `Rails.error` reports handled errors.

## Exercise

Write `with_retries(times, on:)` that yields to a block, rescues the exception class given in `on:`, and retries up to `times` attempts in total. When attempts run out it raises `GaveUp` (a subclass of `StandardError`) whose `cause` is the last original error. Return the block's value on success.

```ruby run
class GaveUp < StandardError; end

def with_retries(times, on:)
  attempts = 0
  begin
    attempts += 1
    yield attempts
  rescue on
    retry if attempts < times
    raise GaveUp, "gave up after #{attempts}"
  end
end

p with_retries(3, on: IOError) { |n| n < 3 ? raise(IOError, "x") : "ok on #{n}" }
begin
  with_retries(2, on: IOError) { raise IOError, "always" }
rescue GaveUp => e
  puts "#{e.message}; cause=#{e.cause.message}"
end
```

### Hint
`retry` re-runs the `begin` body, so keep the counter outside `begin`. Raising inside `rescue` sets `cause` for you.

### Check
The first call prints `"ok on 3"`; the second prints `gave up after 2; cause=always`.
