---
id: background-jobs
title: Background jobs with Active Job
track: rails
module: 6
summary: Move slow or unreliable work out of the request with Active Job, and learn how adapters, retries and discards behave by running them.
related: [controllers, active-record, caching, testing, deployment]
refs:
  - [Rails Guides: Active Job Basics, https://guides.rubyonrails.org/active_job_basics.html]
  - [Rails Guides: Testing Rails Applications (Testing Jobs), https://guides.rubyonrails.org/testing.html#testing-jobs]
  - [Rails API: ActiveJob::Exceptions::ClassMethods (retry_on, discard_on), https://api.rubyonrails.org/classes/ActiveJob/Exceptions/ClassMethods.html]
  - [Rails API: ActiveJob::QueueAdapters, https://api.rubyonrails.org/classes/ActiveJob/QueueAdapters.html]
version: Rails 8.1 on Ruby 3.3. Solid Queue as the production default is **Rails 8.0+** (per the Active Job Basics guide).
---

## 01 — CONCEPT

A web request should answer in milliseconds. Sending an email, resizing an image, calling a payment provider or rebuilding a report can take seconds and can fail. A **background job** is a small object that describes that work; the request *enqueues* it and returns, and a separate worker process picks it up later.

**Active Job** is Rails' common interface for this. You write one job class and `perform_later` it; which queueing system actually stores and runs it is an **adapter**, chosen by configuration. That separation is the design: the same job runs in a test with no infrastructure and in production on a durable queue.

Because the job runs later, in another process, three things are different from calling a method: its arguments must be **serialized** to a queue and back, it may run **more than once**, and it may **fail** with nobody watching. Most of this lesson is about those three.

## 02 — IMPLEMENTATION

Block 1 defines a job and runs it with the `:inline` adapter, which executes `perform` immediately inside `perform_later`. It is useful in scripts and tests because nothing needs to be running.

```ruby run
require "active_job"
ActiveJob::Base.logger = Logger.new(nil)
ActiveJob::Base.queue_adapter = :inline

class GreetJob < ActiveJob::Base
  queue_as :default

  def perform(name, punctuation: "!")
    puts "Hello, #{name}#{punctuation}"
  end
end

puts "before"
GreetJob.perform_later("Ada", punctuation: "?")
puts "after"
GreetJob.perform_now("Grace")
puts GreetJob.queue_adapter.class
puts GreetJob.new("x").queue_name
```

1. `queue_adapter = :inline` selects the adapter; `queue_as :default` names the queue workers read from.
2. `perform_later` enqueues. With `:inline` that means "run now", so the output appears between `before` and `after`. With a real adapter it would return at once and `perform` would run elsewhere.
3. `perform_now` always runs in the current process and never touches the queue; use it in tests or in a console to run the body directly.
4. Positional and keyword arguments both survive the trip, as long as they are serializable.

Block 2 uses the `:test` adapter, which records jobs instead of running them. This is how you assert "the controller enqueued a job" without running the job.

```ruby run
require "active_job"
ActiveJob::Base.logger = Logger.new(nil)
ActiveJob::Base.queue_adapter = :test

class GreetJob < ActiveJob::Base
  queue_as :mailers
  def perform(name) = puts("Hello, #{name}")
end

adapter = ActiveJob::Base.queue_adapter
GreetJob.perform_later("Ada")
puts "enqueued: #{adapter.enqueued_jobs.size}"
entry = adapter.enqueued_jobs.first
puts entry[:job], entry[:args].inspect, entry[:queue]

adapter.perform_enqueued_jobs = true
GreetJob.perform_later("Grace")
```

The first `perform_later` only records the job (nothing is printed by `perform`). After `perform_enqueued_jobs = true` the adapter executes jobs as they arrive, so `Hello, Grace` prints.

## 03 — INTERNAL MECHANICS

`perform_later` builds a job instance, runs its `before_enqueue` callbacks, **serializes** it to a hash (class name, job id, queue, arguments, execution count) and hands that hash to the adapter. A worker later deserializes the hash, instantiates the class and calls `perform`. `perform_now` skips the serialization and queue entirely.

Arguments are serialized by Active Job's own rules: strings, numbers, symbols, dates and times, hashes and arrays of those, and Active Record objects through GlobalID, which stores `gid://app/User/1` and reloads the record when the job runs. Anything else raises `ActiveJob::SerializationError` at enqueue time.

Failure handling is declared on the class. `retry_on SomeError, wait: ..., attempts: n` rescues that error, re-enqueues the job to run later and increments `executions`; when attempts run out the error is re-raised (or passed to a block you give it). `discard_on SomeError` drops the job without retrying. Block 3 drives both through the `:test` adapter by hand, taking each recorded job and executing it.

```ruby run
require "active_job"
ActiveJob::Base.logger = Logger.new(nil)
ActiveJob::Base.queue_adapter = :test

class FlakyError < StandardError; end
class GoneError < StandardError; end

class SyncJob < ActiveJob::Base
  retry_on FlakyError, wait: 5.seconds, attempts: 3
  discard_on GoneError do |job, error|
    puts "discarded #{job.class}: #{error.message}"
  end

  def perform(kind)
    puts "attempt #{executions} (#{kind})"
    raise FlakyError, "boom" if kind == :flaky
    raise GoneError, "record deleted" if kind == :gone
  end
end

adapter = SyncJob.queue_adapter
SyncJob.perform_later(:gone)
SyncJob.perform_later(:flaky)

begin
  while (entry = adapter.enqueued_jobs.shift)
    ActiveJob::Base.execute(entry.reject { |key, _| key.is_a?(Symbol) })
  end
rescue FlakyError => e
  puts "retries exhausted: #{e.class}: #{e.message}"
end
puts "left in queue: #{adapter.enqueued_jobs.size}"
```

The `:gone` job is discarded after one attempt. The `:flaky` job runs three times; each failure puts a new copy on the queue (we execute it at once and ignore the five-second wait) until `attempts: 3` is used up and the error surfaces.

## 04 — COMMON MISTAKES

**Mistake 1: retries on an adapter that cannot delay.** The `:inline` adapter has no way to schedule work for later, so `retry_on ... wait:` fails the moment the first retry is needed:

```ruby run raises
require "active_job"
ActiveJob::Base.logger = Logger.new(nil)
ActiveJob::Base.queue_adapter = :inline

class FlakyError < StandardError; end

class SyncJob < ActiveJob::Base
  retry_on FlakyError, wait: 5.seconds, attempts: 3
  def perform = raise(FlakyError, "boom")
end

SyncJob.perform_later
```

Fix: test retries with the `:test` adapter as in block 3, and run a real queue backend where delays are needed.

**Mistake 2: passing objects that cannot be serialized.** A job argument crosses a process boundary, so it must be plain data (or a GlobalID record), not a live object:

```ruby run raises
require "active_job"
ActiveJob::Base.logger = Logger.new(nil)
ActiveJob::Base.queue_adapter = :test

class ReportJob < ActiveJob::Base
  def perform(formatter); end
end

ReportJob.perform_later(Object.new)
```

Fix: pass an id or a record and rebuild the object inside `perform`.

> **WARNING** Jobs can run twice (a worker may die after doing the work but before acknowledging it, and `retry_on` repeats work by design). Write `perform` so a second run is harmless, for example by checking a `sent_at` column first.

## 05 — PRODUCTION APPLICATION

The Active Job Basics guide says Solid Queue, a database-backed queue, is the default backend from Rails 8 and is already configured for production. It stores jobs in your database instead of requiring a separate service. The guide shows this in `config/environments/production.rb`; these listings are **not run here**, they need a running app:

```ruby
# config/environments/production.rb (as shown in the Active Job Basics guide)
config.active_job.queue_adapter = :solid_queue
config.solid_queue.connects_to = { database: { writing: :queue } }
```

Per the guide, retries are not automatic on Solid Queue: a job that fails without `retry_on` goes straight to the failed executions. So every job that calls an outside service needs an explicit policy:

```ruby
class ExternalApiJob < ApplicationJob
  retry_on Net::OpenTimeout, wait: :exponentially_longer, attempts: 5
  discard_on ActiveJob::DeserializationError   # the record was deleted before the job ran
  def perform(order)
    # call the external API
  end
end
```

What to watch:

- **Transactions.** The guide has a Transactional Integrity section on how Solid Queue enqueuing behaves when the queue shares the application's database; read it before enqueuing inside a transaction.
- **Small arguments.** Pass ids or GlobalID records, never large payloads; reload fresh state in `perform`.
- **Idempotence** (see the warning above), and a monitoring route: the guide mentions Mission Control for inspecting failed jobs.
- **Run the workers.** A deploy that starts only the web process and forgets the job process silently queues work that never runs; the deployment lesson covers process layout.

## Exercise

Write `WelcomeJob` with `perform(email)` that prints `Welcome <email>` and raises `ArgumentError` when the email has no `@`. Add `discard_on ArgumentError` with a block that prints `discarded: <message>`. Using the `:test` adapter, enqueue it for `"ada@example.com"` and `"nope"`, then execute every enqueued job as in block 3.

### Hint

Copy the loop from block 3: shift entries off `adapter.enqueued_jobs` and pass them, minus the symbol keys, to `ActiveJob::Base.execute`.

### Check

The output is exactly two lines: `Welcome ada@example.com` and `discarded: <your message>`, and no exception escapes the script.
