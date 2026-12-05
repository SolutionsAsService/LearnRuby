---
id: service-boundaries
title: Service boundaries, queues and idempotency
track: stack
module: 7
summary: Where to draw a service boundary, sync versus async calls, idempotency keys, the outbox pattern, and a deterministic Queue-and-Thread worker, with the failure modes each one exists to handle.
related: [background-jobs, ruby-and-node, threads, exceptions, rest-apis]
refs:
  - [Ruby docs: Thread::Queue, https://docs.ruby-lang.org/en/3.3/Thread/Queue.html]
  - [Ruby docs: Thread, https://docs.ruby-lang.org/en/3.3/Thread.html]
  - [Ruby docs: Timeout, https://docs.ruby-lang.org/en/3.3/Timeout.html]
  - [Ruby docs: Thread::Mutex, https://docs.ruby-lang.org/en/3.3/Thread/Mutex.html]
  - [Ruby on Rails Guides: Active Job Basics, https://guides.rubyonrails.org/active_job_basics.html]
  - [Ruby on Rails Guides: Active Record Transactions, https://api.rubyonrails.org/classes/ActiveRecord/Transactions/ClassMethods.html]
  - [Ruby on Rails Guides: Active Record Migrations, https://guides.rubyonrails.org/active_record_migrations.html]
version: Ruby 3.3, sqlite3 gem 2.x for the in-memory database
---

## 01 — CONCEPT

A service boundary is a line across which you give up three things: a shared database transaction, a shared deploy, and in-process method calls that cannot fail halfway. In return you get independent deploys and scaling. That is a real cost, so draw the line only where the business already has one: different owners, different rates of change, different data lifetimes, different failure tolerance. "One service per table" or "per Rails model" is the classic wrong cut. A well-factored modular monolith (Rails engines, namespaces, no cross-module table access) gets many of the benefits without the network.

Once a boundary exists, there are two ways to cross it:

- **Synchronous** (HTTP/gRPC request-response): simple to reason about, but the caller's latency and availability now include the callee's. You need timeouts.
- **Asynchronous** (a queue or event stream): the caller hands off a message and moves on. The system tolerates a slow or down consumer, but you accept delay, duplicates and reordering.

```ruby run
require "timeout"

# a dependency that is slow
slow_inventory = -> { sleep 0.3; { in_stock: true } }

begin
  Timeout.timeout(0.05) { slow_inventory.call }
rescue Timeout::Error => e
  puts "sync call gave up: #{e.class}"
end

# the async alternative: hand off and continue
queue = Queue.new
queue << { type: "order_placed", id: 1 }
puts "caller continues immediately; queued: #{queue.size}"
```

## 02 — IMPLEMENTATION

**Idempotency keys.** Networks retry. A client that times out cannot know whether the server did the work, so it sends the request again. If the request creates a charge, that must not charge twice. The client generates a unique `Idempotency-Key` per *intended* operation and reuses it on every retry; the server stores the first result under that key and replays it.

```ruby run
class Payments
  Conflict = Class.new(StandardError)

  def initialize
    @charges = []
    @keys = {}
    @lock = Mutex.new
  end
  attr_reader :charges

  def charge(key:, account:, cents:)
    @lock.synchronize do
      fingerprint = [account, cents]
      if (saved = @keys[key])
        raise Conflict, "key #{key} reused with different parameters" unless saved[:fingerprint] == fingerprint
        return saved[:result].merge(replayed: true)
      end
      @charges << { account: account, cents: cents }
      result = { charge_id: "ch_#{@charges.size}", cents: cents }
      @keys[key] = { fingerprint: fingerprint, result: result }
      result
    end
  end
end

pay = Payments.new
p pay.charge(key: "k-1", account: "a1", cents: 500)
p pay.charge(key: "k-1", account: "a1", cents: 500)   # retry after a timeout
puts "charges recorded: #{pay.charges.size}"
begin
  pay.charge(key: "k-1", account: "a1", cents: 900)
rescue Payments::Conflict => e
  puts "conflict: #{e.message}"
end
```

1. The key is checked and the charge recorded inside one `Mutex#synchronize`, so two concurrent retries cannot both pass the check.
2. The stored `fingerprint` catches a client bug: the same key with different parameters is an error, not a silent replay.
3. A replay returns the original result plus `replayed: true`, so the caller sees the same charge id.

In a real service the key lives in a database table with a unique index, and the insert and the charge happen in one transaction.

**The outbox pattern.** A service changes its database and must tell others. Doing "commit, then publish" is a dual write; if the process dies in between, the event is lost. The fix: write the event to an `outbox` table *in the same transaction* as the business row, and let a separate relay publish rows and mark them sent. The next block uses an in-memory SQLite database, a `Queue` as the broker and a worker thread as the consumer. It is deterministic: the relay runs in the main thread, and the worker's results are collected and printed after it finishes.

```ruby run
require "sqlite3"
require "json"

db = SQLite3::Database.new(":memory:")
db.execute "CREATE TABLE orders (id INTEGER PRIMARY KEY, item TEXT)"
db.execute "CREATE TABLE outbox (id INTEGER PRIMARY KEY, topic TEXT, payload TEXT, sent INTEGER DEFAULT 0)"

def place_order(db, item)
  db.transaction do
    db.execute "INSERT INTO orders (item) VALUES (?)", [item]
    order_id = db.last_insert_row_id
    db.execute "INSERT INTO outbox (topic, payload) VALUES (?, ?)",
               ["order_placed", JSON.generate(order_id: order_id, item: item)]
  end
end

def relay(db, broker)
  db.execute("SELECT id, topic, payload FROM outbox WHERE sent = 0 ORDER BY id").each do |id, topic, payload|
    broker << { event_id: id, topic: topic, payload: JSON.parse(payload) }
    db.execute "UPDATE outbox SET sent = 1 WHERE id = ?", [id]
  end
end

broker = Queue.new
handled = []
worker = Thread.new do
  while (msg = broker.pop) != :stop
    handled << "event #{msg[:event_id]}: #{msg[:payload]['item']} (order #{msg[:payload]['order_id']})"
  end
end

%w[book lamp desk].each { |item| place_order(db, item) }
puts "orders: #{db.get_first_value('SELECT COUNT(*) FROM orders')}, unsent events: #{db.get_first_value('SELECT COUNT(*) FROM outbox WHERE sent = 0')}"
relay(db, broker)
broker << :stop
worker.join
puts handled
puts "unsent events now: #{db.get_first_value('SELECT COUNT(*) FROM outbox WHERE sent = 0')}"
```

1. `place_order` wraps the order row and the outbox row in `db.transaction`: both commit or neither does.
2. `relay` reads unsent rows in id order, publishes, then marks them sent. The `:stop` sentinel tells the worker to end, and `join` waits for it, so the output order never depends on thread scheduling.

## 03 — INTERNAL MECHANICS

`Thread::Queue#pop` blocks the calling thread until an item is available; `push`/`<<` wakes a waiting popper. With MRI's global VM lock only one thread runs Ruby code at a time, but threads switch at blocking points and on a timer, so an unsynchronised "check then act" can still interleave (the `Mutex` above). Queues themselves are thread-safe.

The relay has a window between *publish* and *mark sent*. If the process dies there, the row is still `sent = 0`, and the next relay run publishes it again. So the outbox gives **at-least-once** delivery: no lost events, possible duplicates. Exactly-once across a network is not something a relay can promise; it is approximated by at-least-once delivery plus an **idempotent consumer** that remembers the event ids it has processed (an "inbox" table or a unique index on the event id).

```ruby run
processed = {}
effects = []

consume = lambda do |msg|
  next :duplicate if processed.key?(msg[:event_id])
  effects << "shipped #{msg[:item]}"
  processed[msg[:event_id]] = true
  :ok
end

# the relay published event 1, crashed before marking it sent, and published it again on restart
deliveries = [{ event_id: 1, item: "book" }, { event_id: 1, item: "book" }, { event_id: 2, item: "lamp" }]
deliveries.each { |m| puts "event #{m[:event_id]} -> #{consume.call(m)}" }
puts effects.inspect
```

Ordering: one queue and one consumer preserve publish order; several consumers do not. If order matters per entity (all events of order 7 in sequence), partition by key so one entity always goes to the same consumer.

## 04 — COMMON MISTAKES

**The dual write.** Commit, then publish, with a failure in between. The database says the order exists; nobody was told.

```ruby run
require "sqlite3"

db = SQLite3::Database.new(":memory:")
db.execute "CREATE TABLE orders (id INTEGER PRIMARY KEY, item TEXT)"
broker = Queue.new

def broker_publish(_broker)
  raise IOError, "broker unreachable"
end

db.execute "INSERT INTO orders (item) VALUES ('book')"   # committed
begin
  broker_publish(broker)                                  # fails after the commit
rescue IOError => e
  puts "publish failed: #{e.message}"
end
puts "orders in db: #{db.get_first_value('SELECT COUNT(*) FROM orders')}"
puts "events published: #{broker.size}"
```

Fix: the outbox from section 02, where the intent to publish is part of the commit and a relay retries until it succeeds.

**A poison message kills the worker silently.** An exception inside a thread ends only that thread. Whoever calls `join` sees it re-raised; if nobody joins, the queue stops draining and no one notices. A consumer needs a policy for bad messages: retry a bounded number of times, then park it in a dead-letter list for a human.

```ruby run raises
q = Queue.new
[{ id: 1, qty: 2 }, { id: 2, qty: "two" }].each { |m| q << m }
q << :stop

worker = Thread.new do
  Thread.current.report_on_exception = false   # keep the demo output to the join below
  total = 0
  while (m = q.pop) != :stop
    total += m[:qty] * 10
  end
  total
end
puts worker.value
```

The second message holds `"two"`, and `"two" * 10` is a string, which then fails at `0 + "twotwo..."`, so the thread dies with a `TypeError` and `value` re-raises it in the caller. The fix is to validate at the boundary and dead-letter what does not parse:

```ruby run
q = Queue.new
[{ id: 1, qty: 2 }, { id: 2, qty: "two" }, { id: 3, qty: 5 }].each { |m| q << m }
q << :stop
dead = []

worker = Thread.new do
  total = 0
  while (m = q.pop) != :stop
    if m[:qty].is_a?(Integer)
      total += m[:qty] * 10
    else
      dead << m
    end
  end
  total
end
puts "total: #{worker.value}"
puts "dead letters: #{dead.inspect}"
```

> **WARNING** Do not use `Timeout.timeout` around code that holds locks or writes partial state: it raises inside the block at an arbitrary point. Prefer timeouts built into the client (`Net::HTTP#open_timeout`/`read_timeout`) and make the operation safe to repeat with an idempotency key.

**Retrying non-idempotent calls.** A retry of `POST /charges` without a key doubles the charge. Retry only idempotent operations, or operations carrying a key.

## 05 — PRODUCTION APPLICATION

- **Boundaries**: split on ownership and data, start from a modular monolith, extract a service when a team or scaling need forces it. Each service owns its tables; others call its API or consume its events, never its database.
- **Rails**: Active Job with a real backend (Solid Queue is the Rails 8 default) is the queue-and-worker pair. Jobs are delivered at least once, so make them idempotent: unique constraints, `find_or_create_by` on a natural key, or an idempotency-key table. Enqueueing inside a transaction can run the job before the commit is visible, so enqueue after commit (`after_commit`), or use an outbox when the message must not be lost.
- **Sync calls**: set connect and read timeouts, cap retries with backoff and jitter, and add a circuit breaker so a dead dependency fails fast.
- **Consumers**: dedupe by event id, bound retries, keep a dead-letter store with an alert, and monitor queue depth and age of the oldest message.
- **Outbox relay**: run exactly one relay per outbox (or lock rows with `FOR UPDATE SKIP LOCKED` on PostgreSQL), purge sent rows on a schedule, and index `sent`.
- **Contracts**: version event payloads; add fields, do not repurpose them. See [ruby-and-node](ruby-and-node) for HTTP contracts.
- **Failure modes to rehearse**: consumer down for an hour (queue grows, then catches up); duplicate delivery; out-of-order events; relay crash between publish and mark; broker unreachable (outbox keeps accumulating, the order flow still works).

## Exercise

Make the outbox consumer in section 03 survive a crash. Write a `relay(db, broker, crash_after: nil)` that raises `RuntimeError` after publishing the n-th event when `crash_after` is set, before marking it sent. Place three orders, run the relay with `crash_after: 2`, rescue the error, run it again normally, then feed everything the broker received to an idempotent consumer. Print the broker's message count and the consumer's list of handled event ids.

### Hint
Reuse the schema from section 02, publish then `UPDATE ... SET sent = 1`, and count publishes inside the loop. The restart republishes the event whose row was never marked. The consumer keeps a Hash or Set of seen `event_id`s.

### Check
The broker holds 4 messages (events 1, 2, 2, 3) and the consumer handled exactly `[1, 2, 3]`.
