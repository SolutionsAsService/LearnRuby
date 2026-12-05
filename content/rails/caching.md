---
id: caching
title: Caching
track: rails
module: 6
summary: Use Rails.cache and ActiveSupport::Cache stores to avoid repeating expensive work, with expiry, versioned keys and the stale-data mistakes to avoid.
related: [active-record, views, background-jobs, testing, deployment]
refs:
  - [Rails Guides: Caching with Rails, https://guides.rubyonrails.org/caching_with_rails.html]
  - [Rails API: ActiveSupport::Cache::Store, https://api.rubyonrails.org/classes/ActiveSupport/Cache/Store.html]
  - [Rails API: ActiveSupport::Cache::MemoryStore, https://api.rubyonrails.org/classes/ActiveSupport/Cache/MemoryStore.html]
  - [Rails API: ActiveRecord::Integration (cache_key, cache_version), https://api.rubyonrails.org/classes/ActiveRecord/Integration.html]
version: Rails 8.1 on Ruby 3.3. Solid Cache is included in new Rails 8.0+ apps by default (per the guide); it is not installed here, so every example uses `MemoryStore`.
---

## 01 — CONCEPT

A cache stores the result of expensive work under a **key** so the next request can reuse it. The expensive work may be a slow query, a remote API call or a rendered fragment of HTML. A cache turns "compute every time" into "compute once, then read".

Two problems come with it. A cache returns data that was true *when it was stored*, so you must decide when an entry stops being trusted: after a time (**expiry**) or when the source changes (**invalidation**, usually by putting the change in the key). And a cache is optional: the app must still be correct when an entry is missing, so never treat it as a database.

In Rails, `Rails.cache` is the application-wide cache, an instance of one of the `ActiveSupport::Cache` stores chosen by `config.cache_store`. All stores share one API (`read`, `write`, `fetch`, `delete`, `exist?`), so code written against `MemoryStore` here works against any other store.

## 02 — IMPLEMENTATION

The central method is `fetch(key) { ... }`: return the cached value if present, otherwise run the block, store its result and return it. Block 1 counts how often the block runs and uses a fake clock to cross an expiry.

```ruby run
require "active_support"
require "active_support/cache"
require "active_support/core_ext/numeric/time"
require "active_support/testing/time_helpers"
include ActiveSupport::Testing::TimeHelpers

cache = ActiveSupport::Cache::MemoryStore.new
calls = 0
build_report = proc { calls += 1; "report v#{calls}" }

p cache.fetch("report", expires_in: 10.minutes, &build_report)
p cache.fetch("report", expires_in: 10.minutes, &build_report)
puts "block ran #{calls} time(s)"

travel 11.minutes do
  p cache.exist?("report")
  p cache.fetch("report", expires_in: 10.minutes, &build_report)
end
puts "block ran #{calls} time(s)"

p cache.read("missing")
p cache.write("a", 1)
p cache.delete("a")
p cache.delete("a")
p cache.increment("hits"), cache.increment("hits")
p cache.fetch_multi("x", "y") { |key| key.upcase }
p cache.read_multi("x", "zzz")
```

1. `fetch` with `expires_in: 10.minutes` stores the entry with an expiry. The second call is a hit, so the block runs once in total.
2. `travel 11.minutes` (from `ActiveSupport::Testing::TimeHelpers`) moves the clock forward inside the block. After it, `exist?` is `false` and `fetch` rebuilds: the block now runs a second time.
3. `read` of an unknown key returns `nil`; `write` returns a truthy value; `delete` returns whether something was deleted.
4. `increment` creates a counter on first use; `fetch_multi` and `read_multi` do a batch lookup, and `read_multi` omits missing keys.

Block 2 is about **keys**. A key may be a string, an array, or any object that responds to `cache_key`. Active Record models do, and with `cache_versioning` enabled the key stays the same while a separate **version** (built from `updated_at`) says whether the stored entry is still current.

```ruby run
require "active_record"
require "active_support/testing/time_helpers"
include ActiveSupport::Testing::TimeHelpers

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define { create_table(:posts) { |t| t.string :title; t.timestamps } }

class Post < ActiveRecord::Base
  self.cache_versioning = true
end

cache = ActiveSupport::Cache::MemoryStore.new

travel_to Time.utc(2026, 1, 1, 12) do
  post = Post.create!(title: "v1")
  puts post.cache_key
  puts post.cache_version
  puts post.cache_key_with_version

  cache.write(post, "<html for v1>")
  p cache.read(post)

  travel 1.minute
  post.update!(title: "v2")
  puts post.cache_version
  p cache.read(post)

  cache.write(post, "<html for v2>")
  p cache.read(post)
end

puts ActiveSupport::Cache.expand_cache_key([:users, 1, "profile"])
```

The entry written for version 1 is invisible once the record is updated, because its stored version no longer matches; writing the new version replaces it under the same key, so old versions do not pile up.

## 03 — INTERNAL MECHANICS

A store wraps each value in an `Entry` that records the value, the expiry time and the version. `read` loads the entry, then discards it (returning `nil`) if it is expired or if its version differs from the one you asked for. `fetch` is a read followed, on a miss, by running your block and a write.

`MemoryStore` keeps entries in a Ruby hash inside the process. It has a size limit and evicts the least recently used entries when it is full, and it stores copies, so mutating the object you read does not change the cache. Both facts matter: the memory is private to one process (two Puma workers each have their own), and it vanishes on restart. Block 3 shows the size bound.

```ruby run
require "active_support"
require "active_support/cache"
require "active_support/core_ext/numeric/bytes"

small = ActiveSupport::Cache::MemoryStore.new(size: 2.kilobytes)
20.times { |i| small.write("key#{i}", "v" * 100) }

p small.read("key0")
p small.read("key19").nil?

store = ActiveSupport::Cache::MemoryStore.new
store.write("hash", { "list" => [1, 2] })
copy = store.read("hash")
copy["list"] << 3
p store.read("hash")

p ActiveSupport::Cache.lookup_store(:memory_store).class
p ActiveSupport::Cache.lookup_store(:null_store).class
p ActiveSupport::Cache::NullStore.new.fetch("x") { 5 }
```

`lookup_store` is the function behind `config.cache_store = :memory_store`. `NullStore` accepts writes and never returns them, so `fetch` always runs the block; the Rails test environment template sets it so tests do not see yesterday's cache.

## 04 — COMMON MISTAKES

**Mistake 1: a lambda as the `fetch` block.** `fetch` yields the key (and options) to the block. A `proc` or `do ... end` block ignores extra arguments; a strict lambda does not:

```ruby run raises
require "active_support"
require "active_support/cache"

cache = ActiveSupport::Cache::MemoryStore.new
slow = -> { "expensive result" }
cache.fetch("report", &slow)
```

Fix: use a regular block (`cache.fetch("report") { slow.call }`) or a lambda that accepts the arguments.

**Mistake 2: a key that never changes for data that does.** Caching `"user_count"` forever, or a model's HTML under `"post_html"`, serves stale data after the source changes. Put what the value depends on into the key:

```ruby run
require "active_support"
require "active_support/cache"

cache = ActiveSupport::Cache::MemoryStore.new
Post = Struct.new(:id, :title, :updated_at)

render = lambda do |post|
  cache.fetch(["post_html", post.id, post.updated_at.to_i]) { "<h1>#{post.title}</h1>" }
end

post = Post.new(1, "First", Time.at(1000))
puts render.call(post)
post.title = "Edited"
puts render.call(post)               # same updated_at: stale

post.updated_at = Time.at(2000)
puts render.call(post)               # new key: fresh
```

The second line is stale on purpose: the title changed but `updated_at` did not. In Active Record `touch` and normal saves bump `updated_at`, which is why the model's own key and version are the safest ingredient.

> **WARNING** Never cache anything specific to one user (a "current user" header, a personalized price) under a key shared by everyone. Put the user id into the key or do not cache it.

## 05 — PRODUCTION APPLICATION

In a real app `config.cache_store` selects the store per environment. The Caching with Rails guide lists `:memory_store`, `:file_store`, `:mem_cache_store`, `:redis_cache_store` and `:null_store`, and says new apps generated with Rails 8.0 and later include Solid Cache, a database-backed store, by default. The Rails 8.1 test environment template sets `:null_store`, and the production template comments say the in-process memory store should be replaced with a durable one. `Rails.cache` is then available everywhere, and the guide's fragment caching works in views. These listings are **not run here** because they need a full app:

```erb
<% cache product do %>
  <h2><%= product.name %></h2>
<% end %>
```

```ruby
# config/environments/production.rb
config.cache_store = :solid_cache_store   # per the Rails 8 guide; or :mem_cache_store, :redis_cache_store

# anywhere
Rails.cache.fetch(["exchange_rate", "EUR"], expires_in: 5.minutes, race_condition_ttl: 10.seconds) do
  ExchangeRates.fetch("EUR")
end
```

What to watch:

- **Cold start and stampedes.** When a hot key expires, every request misses at once. The guide describes `race_condition_ttl`, which lets one process rebuild while others briefly reuse the old value.
- **Process-local stores in production.** `MemoryStore` per worker means inconsistent answers between workers; use a shared store.
- **Keys and versions.** Prefer a model in the key (or Rails' `cache` helper) over hand-written strings, and include a version component when the cached format changes.
- **Measure.** A cache that is rarely hit is only added complexity; the hit rate belongs in your metrics.
- **Correctness first.** The code must work with a `NullStore`; the cache only makes it faster.

## Exercise

Write `ExchangeRate.fetch(code)` that returns `"rate-for-#{code}-v#{n}"` where `n` counts how many times the real lookup ran. Cache it with `MemoryStore#fetch` for 1 minute. Call it twice for `"EUR"` and once for `"USD"`, then move the clock 2 minutes forward with `travel` and call `"EUR"` again.

### Hint

Keep a module-level counter incremented only inside the `fetch` block, and key the cache by `["rate", code]`. Require `active_support/testing/time_helpers` and `include ActiveSupport::Testing::TimeHelpers` for `travel`.

### Check

The values are `rate-for-EUR-v1`, `rate-for-EUR-v1` (cached), `rate-for-USD-v2`, then `rate-for-EUR-v3` after the clock moves, and the counter ends at 3.
