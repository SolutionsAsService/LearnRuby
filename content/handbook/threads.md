---
id: threads
title: Threads, Mutex, Queue and the GVL
track: handbook
module: 3
summary: How Ruby threads work under the Global VM Lock, what the lock does and does not protect, and how to coordinate threads with Mutex and Queue.
related: [fibers, exceptions, performance, garbage-collection]
refs:
  - [Ruby docs: Thread, https://docs.ruby-lang.org/en/3.3/Thread.html]
  - [Ruby docs: Thread::Mutex, https://docs.ruby-lang.org/en/3.3/Thread/Mutex.html]
  - [Ruby docs: Thread::Queue, https://docs.ruby-lang.org/en/3.3/Thread/Queue.html]
  - [Ruby docs: Ractor, https://docs.ruby-lang.org/en/3.3/Ractor.html]
version: Ruby 3.3 (CRuby / MRI)
---

## 01 — CONCEPT

`Thread.new { ... }` starts a real operating-system thread that runs Ruby code. In CRuby (the standard interpreter) all threads of a process share one *Global VM Lock*, the GVL (also called the GIL). Only the thread holding the GVL executes Ruby code at any moment. The lock is released while a thread blocks on I/O, `sleep`, `Queue#pop` and similar, and is handed over on a timer (a running thread is asked to yield after a time slice, on the order of 100 ms). So threads give you concurrency for I/O-bound work, but pure-Ruby CPU work does not run in parallel across threads.

What the GVL guarantees: the VM's own data structures stay consistent, and a single C-implemented method call is not interrupted halfway. What it does not guarantee: that a sequence of Ruby operations is atomic. `count += 1` is a read, an add and a write, and the VM may switch threads between them. Your data races are still your problem. JRuby and TruffleRuby have no GVL, so code that merely "works under the GVL" is not portable. Ractor, introduced in Ruby 3.0 and still experimental in 3.3, is the isolation-based route to true parallelism in CRuby; this lesson only mentions it.

## 02 — IMPLEMENTATION

A worker pool: a `Queue` hands out jobs, a `Mutex` protects the shared results array, and `:stop` sentinels end the workers.

```ruby run
jobs = Queue.new
results = []
lock = Mutex.new

workers = 3.times.map do |id|
  Thread.new do
    while (job = jobs.pop) != :stop
      value = job * job
      lock.synchronize { results << [job, value] }
    end
  end
end

(1..6).each { |n| jobs << n }
3.times { jobs << :stop }
workers.each(&:join)

p results.sort
```

1. `Queue` is thread-safe; `pop` blocks (releasing the GVL) while it is empty.
2. Each worker loops until it pops the `:stop` sentinel. One sentinel per worker is needed.
3. `lock.synchronize { ... }` makes the append exclusive. Appending to an Array is not guaranteed safe across implementations, so protect shared mutable state anyway.
4. Completion order depends on scheduling, so the output sorts `results` before printing. Never print in completion order if you want deterministic output.
5. `join` waits for each thread; `Thread#value` joins and returns the block's last value.

## 03 — INTERNAL MECHANICS

Each Ruby thread maps to a native thread. A thread must acquire the GVL before running Ruby code. Blocking C functions release it through "blocking region" wrappers, which is why 10 threads each waiting on a socket overlap well. A running thread is interrupted by a timer so others get a turn, and the check happens at safe points between VM instructions, not inside one.

This is why `count += 1` can lose updates: the sequence is several instructions and a switch can land between the read and the write. The block below forces that interleaving with two queues so the result is deterministic, even though the GVL is present.

```ruby run
count = 0
a_has_read = Queue.new
b_is_done  = Queue.new

a = Thread.new do
  tmp = count            # reads 0
  a_has_read << true
  b_is_done.pop          # lets B run completely
  count = tmp + 1        # writes 1, losing B's update
end

b = Thread.new do
  a_has_read.pop
  tmp = count            # also reads 0
  count = tmp + 1
  b_is_done << true
end

[a, b].each(&:join)
puts "two increments, count = #{count}"
```

The fix is to make the read-modify-write one critical section with a `Mutex`. Mutexes are not reentrant in Ruby: locking one you already hold raises `ThreadError`. Threads are also created with `Thread.report_on_exception` true by default, so an unhandled error prints to stderr, and the exception is re-raised in whoever calls `join` or `value`.

```ruby run
Thread.report_on_exception = false     # keep output tidy for this demo
t = Thread.new { raise ArgumentError, "worker failed" }
begin
  t.value
rescue => e
  puts "caller saw #{e.class}: #{e.message}"
end
p t.status   # nil means it terminated with an exception
```

## 04 — COMMON MISTAKES

**Locking a Mutex twice from the same thread.** Ruby's Mutex is not reentrant, so a method that locks and calls another method that locks would deadlock; Ruby detects it and raises `ThreadError`.

```ruby run raises
lock = Mutex.new
def outer(lock) = lock.synchronize { inner(lock) }
def inner(lock) = lock.synchronize { :never }
outer(lock)
```

**Assuming the GVL makes shared state safe.** Block 2 of this lesson shows a lost update with the GVL present. Guard compound operations with a `Mutex`, or use a `Queue` so only one thread ever owns the data.

> **WARNING** Code that passes under MRI by luck often fails under JRuby or after a Ruby upgrade changes timing. Absence of an observed race is not evidence of safety, so never write tests that "usually pass" for threaded code.

**Forgetting to join, or losing exceptions.** The main thread exiting kills the others without waiting. With `report_on_exception = false` a failed thread is silent until `join`/`value`. Always join, and decide where errors surface.

**Expecting CPU speed-ups.** Splitting a pure-Ruby computation across threads on CRuby does not use more than one core for Ruby code. I did not benchmark this here, since timings are not deterministic. For CPU parallelism use processes (`fork`, `Process`) or Ractors.

## 05 — PRODUCTION APPLICATION

Puma, Sidekiq and most Rails stacks run many threads per process. The GVL makes this useful because requests spend most of their time waiting on the database and network. Size pools to that waiting: Active Record's connection pool must be at least the number of threads that use it, and each thread checks a connection out and returns it.

Rules that hold up: share as little mutable state as possible; make globals and class-level caches thread-safe with a `Mutex` or `Concurrent::Map` (from `concurrent-ruby`); never mutate constants in request paths; prefer `Queue`/`SizedQueue` (back-pressure via a size limit) over ad hoc flags; use `Timeout` sparingly because it raises asynchronously inside arbitrary code. Thread-local state (`Thread.current[:x]` is actually fiber-local, `thread_variable_set` is per thread) leaks between requests if you do not reset it. When a process must use many cores, run several processes behind one server rather than hoping threads parallelise.

## Exercise

Write `parallel_map(items, workers:) { |x| ... }` that processes items using a pool of threads and returns results in the **original order**. Use a `Queue` of `[index, item]` pairs and write each result into a preallocated array by index. Run it with `workers: 3` on `1..8` squaring each number.

### Hint
Each thread writes to a distinct slot (`out[index] = ...`), so no Mutex is needed for the writes themselves; do not push to a shared array in completion order. End workers by closing the queue and handling the `nil` from `pop`.

### Check
Prints `[1, 4, 9, 16, 25, 36, 49, 64]` regardless of scheduling.

```ruby run
def parallel_map(items, workers:)
  q = Queue.new
  items.each_with_index { |x, i| q << [i, x] }
  q.close
  out = Array.new(items.size)
  threads = workers.times.map do
    Thread.new do
      while (pair = q.pop)
        i, x = pair
        out[i] = yield(x)
      end
    end
  end
  threads.each(&:join)
  out
end

p parallel_map((1..8).to_a, workers: 3) { |x| x * x }
```
