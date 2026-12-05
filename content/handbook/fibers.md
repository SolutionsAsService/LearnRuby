---
id: fibers
title: Fibers and the Fiber Scheduler
track: handbook
module: 3
summary: Fibers as cooperatively scheduled coroutines, how Enumerator#next uses them, and what the Fiber::Scheduler interface adds in Ruby 3.
related: [enumerators, threads, blocks-iterators, performance]
refs:
  - [Ruby docs: Fiber, https://docs.ruby-lang.org/en/3.3/Fiber.html]
  - [Ruby docs: Fiber::Scheduler (interface), https://docs.ruby-lang.org/en/3.3/Fiber/Scheduler.html]
  - [Ruby docs: Enumerator, https://docs.ruby-lang.org/en/3.3/Enumerator.html]
version: Ruby 3.3 ; Fiber storage (Fiber[]) needs Ruby 3.2+
---

## 01 — CONCEPT

A `Fiber` is a unit of execution with its own stack that runs only when you ask it to. `fiber.resume` starts or continues it; `Fiber.yield` suspends it and hands control back to whoever resumed it. Nothing preempts a fiber: switching happens at exactly the points your code (or a scheduler) chooses. This is cooperative multitasking, in contrast to threads, which the VM and OS can interrupt at almost any time.

Two reasons to care. First, fibers give you coroutines: generators, pipelines and state machines written as straight-line code. Second, since Ruby 3.0 a *fiber scheduler* can be installed per thread. Blocking operations (`sleep`, socket reads, `Queue#pop`, `Mutex#lock`) then switch to another fiber instead of blocking the thread, so one thread can multiplex many I/O-bound tasks without callbacks. Ruby ships only the interface; the event loop comes from a gem such as `async` or `libev_scheduler`.

## 02 — IMPLEMENTATION

First, plain resume and yield, passing values both ways.

```ruby run
f = Fiber.new do |x|
  puts "started with #{x}"
  y = Fiber.yield x * 2
  puts "resumed with #{y}"
  :finished
end

p f.resume(1)
p f.resume(10)
p f.alive?
```

1. `Fiber.new do |x|` stores the block; nothing runs yet.
2. The first `f.resume(1)` runs the block with `x = 1`. `Fiber.yield x * 2` suspends and makes `resume` return `2`.
3. The second `f.resume(10)` continues after the yield; `10` becomes the value of the `Fiber.yield` expression, so `y = 10`.
4. When the block ends, its last value (`:finished`) is returned from that `resume`, and `alive?` is `false`.

Now the scheduler hooks. A scheduler is any object implementing a handful of methods. The one below is a toy for teaching: it fakes time (no real waiting), so it is deterministic. It implements `fiber` (called by `Fiber.schedule`), `kernel_sleep`, `block`/`unblock`, `io_wait`, and `close`, which runs the loop when the thread ends. A real scheduler also implements `io_read`, `io_write`, `process_wait`, timeouts and more, over `epoll` or `kqueue`.

```ruby run
class TinyScheduler
  attr_reader :now

  def initialize
    @sleeping = []
    @now = 0
    @seq = 0
  end

  def fiber(&block)
    f = Fiber.new(blocking: false, &block)
    f.resume
    f
  end

  def kernel_sleep(duration = nil)
    @sleeping << [@now + duration, (@seq += 1), Fiber.current]
    Fiber.yield
  end

  def block(blocker, timeout = nil) = Fiber.yield
  def unblock(blocker, fiber) = fiber.resume
  def io_wait(io, events, timeout) = events

  def close
    until @sleeping.empty?
      @sleeping.sort!
      at, _, f = @sleeping.shift
      @now = at
      f.resume
    end
  end
end

Thread.new do
  s = TinyScheduler.new
  Fiber.set_scheduler(s)
  Fiber.schedule { puts "A start"; sleep 2; puts "A done at t=#{s.now}" }
  Fiber.schedule { puts "B start"; sleep 1; puts "B done at t=#{s.now}" }
  puts "thread body finished, scheduler runs next"
end.join
```

The two tasks start in order, but `B` finishes first because it sleeps for less virtual time, even though both are "sleeping" in the same thread. Plain `sleep` inside the block was intercepted by `kernel_sleep`.

## 03 — INTERNAL MECHANICS

Each fiber has its own VM stack, but all fibers of a thread share that thread's native thread and the GVL. A fiber switch is a context switch inside one thread, which is much cheaper than a thread switch. A fiber belongs to the thread that created it: resuming it from another thread raises `FiberError`.

Fibers have a *blocking* flag. `Fiber.new` defaults to non-blocking (`blocking: false`) in Ruby 3, while the thread's root fiber is blocking. The scheduler hooks fire only when the current fiber is non-blocking and a scheduler is set; in a blocking fiber `sleep` really sleeps. `Fiber.schedule` creates a non-blocking fiber through the scheduler's `fiber` hook and raises `RuntimeError` if no scheduler is set. When a thread exits, Ruby calls the scheduler's `close`, and that is where the event loop runs until all fibers finish.

`Enumerator#next` is built on fibers: the enumerator's block runs inside a fiber that suspends at each `yielder << value`. That is why `next` has the cross-thread restriction too.

Ruby 3.2 added fiber-local storage: `Fiber[:key] = value` is inherited by a copy in child fibers, and `Fiber.new(storage: nil)` starts empty.

```ruby run
p Fiber.current.blocking?
p Fiber.new { Fiber.current.blocking? }.resume
p Fiber.new(blocking: true) { Fiber.current.blocking? }.resume

e = Enumerator.new { |y| y << 1; y << 2 }
p e.next
t = Thread.new { e.next rescue "#{$!.class}: #{$!.message}" }
puts t.value

Fiber[:request_id] = "r-1"
p Fiber.new { Fiber[:request_id] }.resume
p Fiber.new(storage: nil) { Fiber[:request_id] }.resume
```

## 04 — COMMON MISTAKES

**Resuming a finished fiber.** A fiber that has returned is dead and cannot be restarted. Create a new one.

```ruby run raises
f = Fiber.new { :once }
f.resume
f.resume
```

**Calling `Fiber.schedule` with no scheduler.** It is not a plain "spawn": without `Fiber.set_scheduler` it raises `RuntimeError: No scheduler is available!` (I ran this), because there is nowhere to run the block.

> **WARNING** A scheduler makes blocking calls cooperative only when they go through hooks it implements. A C extension doing blocking I/O, or a CPU-bound loop, never yields, and every other fiber on that thread waits. Fibers are not parallelism.

**Assuming fibers run in parallel or are preempted.** They interleave only at yield points; a loop that never yields starves the others. Interleaving is something your code (or the scheduler) does explicitly.

## 05 — PRODUCTION APPLICATION

Most Ruby programs use fibers indirectly: `Enumerator#next`, lazy enumerators and external iteration all rely on them. Directly, they appear in schedulers: the `async` gem and the Falcon web server run one fiber per request on an event loop, which suits servers holding many mostly-idle connections. Rails' own thread-per-request servers (Puma) do not use a scheduler by default.

Things to watch. `Thread#thread_variable_get` is per *thread*, shared by all fibers on it, while `Thread#[]` (and `Thread.current[:x]`) is per fiber; so code that sets `Thread.current[:x]` and then runs work in a new fiber will not see the value there. Prefer fiber storage (`Fiber[]`) for per-task context. Database drivers and HTTP clients must be scheduler-aware to benefit; check each. Keep CPU-heavy work off the loop thread. Finally, treat the toy scheduler above as a map of the interface, not code to ship: use an existing, tested scheduler.

## Exercise

Write a generator fiber `counter(limit)` that yields `1..limit` one value per `resume`, then returns `:done`. Drive it with a loop that stops when the fiber is no longer alive and prints each yielded value.

### Hint
`Fiber.yield i` inside the block hands `i` to `resume`. The last `resume` returns the block's final value, so check `alive?` after resuming, before printing.

### Check
Output is `1`, `2`, `3` on separate lines, then `done`.

```ruby run
def counter(limit)
  Fiber.new do
    (1..limit).each { |i| Fiber.yield i }
    :done
  end
end

f = counter(3)
loop do
  v = f.resume
  if f.alive?
    puts v
  else
    puts v
    break
  end
end
```
