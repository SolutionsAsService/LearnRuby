---
id: testing
title: Testing with Minitest
track: rails
module: 6
summary: Write and run Rails tests the way Rails ships them (Minitest through ActiveSupport::TestCase), with model, job and request tests, deterministic ordering and honest failure output.
related: [rest-apis, background-jobs, action-cable, validations, deployment]
refs:
  - [Rails Guides: Testing Rails Applications, https://guides.rubyonrails.org/testing.html]
  - [Rails API: ActiveSupport::TestCase, https://api.rubyonrails.org/classes/ActiveSupport/TestCase.html]
  - [Rails API: ActionDispatch::IntegrationTest, https://api.rubyonrails.org/classes/ActionDispatch/IntegrationTest.html]
  - [Rails API: ActiveJob::TestHelper, https://api.rubyonrails.org/classes/ActiveJob/TestHelper.html]
version: Rails 8.1 on Ruby 3.3 with Minitest 5.20 (the installed gem). RSpec appears only as an un-run comparison.
---

## 01 — CONCEPT

A test is a small program that calls your code and asserts what it should do. Its value is not the day you write it; it is the day six months later when someone changes a validation and the failing test points at exactly what broke.

Rails ships with **Minitest**, Ruby's standard test library, wrapped by `ActiveSupport::TestCase` (adds `test "name" do`, `setup`, `assert_difference`, time helpers) and `ActionDispatch::IntegrationTest` (drives the whole Rack stack with `get`, `post`, `assert_response`). New apps get a `test/` directory laid out by type (`models`, `controllers`, `integration`, `jobs`, `mailers`), and `bin/rails test` runs them.

The shape of every test is the same: **arrange** some state, **act** by calling the code, **assert** the result. Good tests are fast, independent (any order, any subset) and deterministic. Minitest enforces independence by running tests in a **random order**, which is why a test run prints a seed: `--seed 1` reproduces the same order.

## 02 — IMPLEMENTATION

You normally run tests with `bin/rails test`. The blocks here call `Minitest.run` directly inside the script, with a seed, and drop the "Finished in" timing line so the output is the same every time. Block 1 is the smallest useful suite, with one test that fails on purpose to show what a failure report says.

```ruby run
require "active_support"
require "active_support/test_case"
require "minitest"
require "stringio"

class Cart
  attr_reader :items

  def initialize = @items = []
  def add(name, cents) = @items << [name, cents]
  def total = @items.sum { |_, cents| cents }
end

class CartTest < ActiveSupport::TestCase
  setup { @cart = Cart.new }

  test "empty cart totals zero" do
    assert_equal 0, @cart.total
  end

  test "adds up prices" do
    @cart.add("pen", 150)
    @cart.add("ink", 350)
    assert_equal 500, @cart.total
  end

  test "wrong expectation, on purpose" do
    @cart.add("pen", 150)
    assert_equal 200, @cart.total
  end

  test "missing method raises" do
    assert_raises(NoMethodError) { @cart.checkout }
  end

  test "not ready yet" do
    skip "discount rules are not specified"
  end
end

$stdout = StringIO.new
Minitest.run(["--seed", "1"])
report = $stdout.string
$stdout = STDOUT
puts report.lines.reject { |l| l.start_with?("Finished in") }.join.gsub(__FILE__, "cart_test.rb")
```

1. `test "name" do ... end` is `ActiveSupport::TestCase`'s declarative form: it defines a method named `test_name_with_underscores`.
2. `setup { ... }` runs before every test, so each one gets a fresh `Cart`: tests do not share state.
3. `assert_equal expected, actual` takes the **expected value first**. The failure report prints `Expected: 200` and `Actual: 150` in that order; swapping the arguments makes the message lie.
4. `assert_raises(NoMethodError) { ... }` passes only if the block raises that class.
5. The summary line counts runs, assertions, failures, errors and skips. `F` marks a failure, `S` a skip, `.` a pass, `E` an error (an exception that was not an assertion).

Block 2 tests an Active Record model and a job, the two things most Rails apps test first. `assert_difference` checks that an expression changes by an amount around a block, and `ActiveJob::TestHelper` adds `assert_enqueued_with`, which uses the `:test` queue adapter from the background-jobs lesson.

```ruby run
require "active_support"
require "active_support/test_case"
require "active_record"
require "active_job"
require "active_job/test_helper"
require "minitest"
require "stringio"

ActiveJob::Base.logger = Logger.new(nil)
ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define { create_table(:posts) { |t| t.string :title } }

class Post < ActiveRecord::Base
  validates :title, presence: true
end

class WelcomeJob < ActiveJob::Base
  def perform(title); end
end

class PostTest < ActiveSupport::TestCase
  include ActiveJob::TestHelper

  test "blank title is invalid" do
    post = Post.new(title: "")
    assert_not post.valid?
    assert_includes post.errors[:title], "can't be blank"
  end

  test "create adds one row" do
    assert_difference("Post.count", 1) { Post.create!(title: "x") }
  end

  test "enqueues a welcome job" do
    assert_enqueued_with(job: WelcomeJob, args: ["x"]) { WelcomeJob.perform_later("x") }
  end
end

$stdout = StringIO.new
Minitest.run(["--seed", "1"])
report = $stdout.string
$stdout = STDOUT
puts report.lines.reject { |l| l.start_with?("Finished in") }.join
```

## 03 — INTERNAL MECHANICS

`ActiveSupport::TestCase` is a subclass of `Minitest::Test`. When Minitest runs, it collects every subclass, lists their `test_*` methods, shuffles them with the seed and runs each one on a **new instance** of the class: that is why instance variables set in one test never reach another. Around each test it calls `setup`, then the test, then `teardown`; assertions are methods that record a count and raise `Minitest::Assertion` on failure, which the runner catches and reports as `F`.

In a generated Rails app the glue lives in `test/test_helper.rb` (which loads the app in the `test` environment, sets up fixtures and wraps each test in a database **transaction** that is rolled back afterwards, so tests start from the same data). The standalone scripts here skip that, which is why block 2 uses a throwaway in-memory database.

`ActionDispatch::IntegrationTest` goes further: `get "/ping"` builds a Rack request and sends it through the real middleware stack and router into your controller, then exposes `response`. Block 3 runs one against a one-file API.

```ruby run
require "rails"
require "action_controller/railtie"
require "action_dispatch/testing/integration"
require "minitest"
require "stringio"

class TestApp < Rails::Application
  config.eager_load = false
  config.secret_key_base = "x" * 64
  config.logger = Logger.new(nil)
  config.hosts.clear
  config.api_only = true
end

class PingController < ActionController::API
  def index = render(json: { pong: true })
end

TestApp.initialize!
TestApp.routes.draw { get "/ping", to: "ping#index" }

class PingTest < ActionDispatch::IntegrationTest
  test "ping returns json" do
    get "/ping"
    assert_response :success
    assert_equal({ "pong" => true }, response.parsed_body)
  end

  test "unknown path is a 404" do
    get "/nope"
    assert_response :not_found
  end
end

$stdout = StringIO.new
Minitest.run(["--seed", "1"])
report = $stdout.string
$stdout = STDOUT
puts report.lines.reject { |l| l.start_with?("Finished in") }.join
```

## 04 — COMMON MISTAKES

**Mistake 1: two tests with the same name.** With plain `def test_x` methods the second definition quietly replaces the first. `ActiveSupport::TestCase` refuses at load time, which saves you from a test that never runs:

```ruby run raises
require "active_support"
require "active_support/test_case"

class CartTest < ActiveSupport::TestCase
  test "adds up prices" do
    assert true
  end

  test "adds up prices" do
    assert true
  end
end
```

Fix: give every test a distinct, descriptive name.

**Mistake 2: tests that depend on each other or on order.** A test that only passes after another created a record will fail under another seed. The cure is to build what each test needs in `setup` or inside the test, and to reproduce a failing order with the seed printed in the failure report (`bin/rails test --seed 1`).

**Mistake 3: asserting on the wrong layer.** Test validation rules in model tests and status codes in integration tests; a validation checked through a full HTTP request fails for unrelated reasons.

> **WARNING** A test that always passes is worse than none. After writing a test, make the code wrong on purpose (or write the test first) and watch it fail once, as block 1 does, before you trust it.

## 05 — PRODUCTION APPLICATION

Real projects run the suite on every push in CI and treat a red build as a stop sign. The listings below are **not run here** because they need a generated app.

```bash
bin/rails test                         # whole suite
bin/rails test test/models/post_test.rb          # one file
bin/rails test test/models/post_test.rb:12       # one test, by line
bin/rails test --seed 1                # reproduce an order
```

```yaml
# test/fixtures/users.yml  (fixtures are loaded once, then each test runs in a rolled-back transaction)
ada:
  email_address: ada@example.com
  password_digest: <%= BCrypt::Password.create("password") %>
```

Many teams use RSpec instead. It is a separate gem (not installed here), so this comparison is **not run**: the same cart test reads as a specification with `describe` and `it`, and `expect(...).to eq(...)` replaces `assert_equal`.

```ruby
RSpec.describe Cart do
  it "adds up prices" do
    cart = Cart.new
    cart.add("pen", 150)
    cart.add("ink", 350)
    expect(cart.total).to eq(500)
  end
end
```

What to watch in production codebases:

- **Speed.** A suite that takes ten minutes stops being run. Keep most tests at the model level, use `parallelize` in `test_helper.rb` (described in the guide), and avoid sleeping.
- **Flaky tests.** The usual causes are order dependence, real time and real network. Freeze or move the clock with `travel_to`, stub the network, and use the `:test` adapters for jobs and cable.
- **Fixtures vs factories.** Rails ships fixtures; factories (a separate gem) build records in code. Either works; do not mix both styles for the same models.

## Exercise

Write `Temperature` with a class method `Temperature.celsius_to_fahrenheit(c)` and an `ActiveSupport::TestCase` with three tests: 0 gives 32, 100 gives 212, and passing `nil` raises `NoMethodError` or `TypeError` (use `assert_raises` with the class you actually get). Run them with `Minitest.run(["--seed", "1"])` as in block 1.

### Hint

`c * 9.0 / 5 + 32` gives a float, so compare with `assert_in_delta` or assert `32.0`. Run `nil * 9.0` once in `ruby -e` to see which exception class it raises before you write the third test.

### Check

The summary line reads `3 runs, 3 assertions, 0 failures, 0 errors, 0 skips`.
