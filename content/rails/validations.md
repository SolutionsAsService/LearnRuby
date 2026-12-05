---
id: validations
title: Validations
track: rails
module: 5
summary: Declaring rules on models, reading errors.full_messages, custom validators and conditions, and why a database constraint must back every uniqueness rule.
related: [active-record, migrations, associations, controllers]
refs:
  - [Rails Guides: Active Record Validations, https://guides.rubyonrails.org/active_record_validations.html]
  - [Rails API: ActiveModel::Validations, https://api.rubyonrails.org/classes/ActiveModel/Validations.html]
  - [Rails API: ActiveModel::Errors, https://api.rubyonrails.org/classes/ActiveModel/Errors.html]
version: Ruby 3.3 ; Rails 8.1
---

## 01 — CONCEPT

A validation is a rule a record must satisfy before Active Record will save it. Rules live on the model, so they apply no matter how the record is created: a form, an API call, a console session, or a job. When a rule fails, the record is not written, and the reasons are collected on `record.errors` so a form or an API response can display them.

Validations exist to give users fast, readable feedback. They are **not** a substitute for database constraints. A validation runs in Ruby before the `INSERT`; two processes can pass the same check at the same moment, and several methods skip validations entirely. The robust design uses both: validations for friendly messages, database constraints (`null: false`, unique indexes, foreign keys) for guarantees.

The same machinery comes from `ActiveModel::Validations`, which is why plain Ruby classes that include `ActiveModel::Model` (form objects, for example) can use the same declarations and the same `errors` API.

## 02 — IMPLEMENTATION

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define do
  create_table :users do |t|
    t.string  :email
    t.string  :name
    t.integer :age
    t.string  :role
    t.index :email, unique: true
  end
end

class User < ActiveRecord::Base
  validates :email, presence: true,
                    uniqueness: { case_sensitive: false },
                    format: { with: /\A[^@\s]+@[^@\s]+\z/, message: "is not an email" }
  validates :name, length: { minimum: 2, maximum: 10 }
  validates :age, numericality: { only_integer: true, greater_than_or_equal_to: 18 }, allow_nil: true
  validates :role, inclusion: { in: %w[member admin] }, allow_nil: true
  validate :name_not_reserved

  private

  def name_not_reserved
    errors.add(:name, "cannot be root") if name == "root"
  end
end

user = User.new(email: "bad", name: "x", age: 12, role: "boss")
puts user.valid?
puts user.errors.full_messages
puts user.errors[:email].inspect
puts user.errors.details[:age].inspect
puts user.errors.where(:name).map(&:type).inspect

User.create!(email: "a@b.co", name: "Ann")
dup = User.new(email: "A@B.CO", name: "Ann2")
puts dup.valid?
puts dup.errors.full_messages
puts User.new(email: "ok@ok.io", name: "Fine").valid?
```

1. `validates :email, presence: true, uniqueness: {...}, format: {...}` stacks several validators on one attribute. Each failing validator adds its own message, so a blank email produces both "can't be blank" and "is not an email".
2. `uniqueness: { case_sensitive: false }` runs a `SELECT` for a conflicting row; `"A@B.CO"` conflicts with `"a@b.co"`.
3. `length:`, `numericality:`, and `inclusion:` take options like `minimum:`, `greater_than_or_equal_to:`, and `in:`. `allow_nil: true` skips the validator when the value is `nil`.
4. `validate :name_not_reserved` registers a custom method. It adds to `errors` and does not return a boolean; the record is invalid when `errors` is non-empty.
5. `valid?` runs all validations and fills `errors`. `errors.full_messages` prefixes each message with the attribute name; `errors[:email]` gives the bare messages; `errors.details` gives machine-readable codes (`:greater_than_or_equal_to` with the value and count), which APIs should use instead of parsing text.
6. `errors.where(:name).map(&:type)` returns the error types (`:too_short`) for one attribute.

Conditions and contexts make rules apply only where they should.

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define do
  create_table(:accounts) { |t| t.string :email; t.string :plan; t.string :card_token }
end

class Account < ActiveRecord::Base
  validates :email, presence: true
  validates :card_token, presence: true, if: -> { plan == "paid" }
  validates :plan, inclusion: { in: %w[free paid] }, on: :create
end

free = Account.new(email: "a@x.io", plan: "free")
paid = Account.new(email: "b@x.io", plan: "paid")
puts free.valid?
puts paid.valid?
puts paid.errors.full_messages.inspect

acct = Account.create!(email: "c@x.io", plan: "free")
acct.plan = "mystery" # the inclusion rule runs only on create
puts acct.valid?
puts acct.valid?(:create)
puts acct.errors.full_messages.inspect
```

`if:` and `unless:` take a symbol or lambda, and `on: :create` or `on: :update` limit when the rule runs. Calling `valid?(:create)` forces a context.

## 03 — INTERNAL MECHANICS

`validates` is shorthand: for each key (`presence`, `format`, ...) Rails finds a validator class (`ActiveRecord::Validations::PresenceValidator`, `ActiveModel::Validations::FormatValidator`) and registers it as a `:validate` callback on the model. `valid?` clears the errors, runs that callback chain, and returns whether `errors` is empty. `save`, `create`, and `update` call `valid?` first and return `false` (or raise, for the bang methods) when it fails. Nothing is sent to the database in that case.

`ActiveModel::Errors` holds `Error` objects, each with an attribute, a type (`:blank`, `:too_short`), and options. Messages are looked up through I18n using the model and attribute names, and `full_messages` prepends the humanised attribute name. That is why you can change wording in locale files without touching the model.

The uniqueness validator issues a `SELECT` before the insert. Between the `SELECT` and the `INSERT` another process may insert the same value, so the validation can pass and the insert can still conflict. Only a unique index closes that window, and when it triggers, the database raises `ActiveRecord::RecordNotUnique`.

## 04 — COMMON MISTAKES

The usual failure is using a bang method and letting the validation error escape. `create!`, `save!`, and `update!` raise `ActiveRecord::RecordInvalid`, whose message is the joined `full_messages`.

```ruby run raises
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define { create_table(:users) { |t| t.string :email } }

class User < ActiveRecord::Base
  validates :email, presence: true
end

User.create!(email: "")
```

In a controller, prefer the non-bang `save` and branch on its result (render the form with status 422 on failure), or rescue `RecordInvalid` and use `e.record.errors`. Use bang methods in seeds, scripts, and tests where failure should stop the run.

The second mistake is trusting validations as constraints.

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define do
  create_table(:users) { |t| t.string :email; t.index :email, unique: true }
end

class User < ActiveRecord::Base
  validates :email, presence: true, uniqueness: true
end

User.create!(email: "a@b.co")

dup = User.new(email: "a@b.co")
puts "valid?: #{dup.valid?}"
puts dup.errors.full_messages.inspect

begin
  dup.save(validate: false) # skips the check, as a race between two processes would
rescue ActiveRecord::RecordNotUnique => e
  puts "database said no: #{e.class}"
end

user = User.create!(email: "z@z.zz")
user.update_column(:email, "") # skips validations and callbacks
puts user.reload.valid?
```

`save(validate: false)`, `update_column(s)`, `update_all`, `insert_all`, and `delete` bypass validations. The unique index is what actually stopped the duplicate.

> **WARNING** `validates :x, presence: true` on a boolean column rejects `false`, because `false.blank?` is true. For booleans use `inclusion: { in: [true, false] }`.

## 05 — PRODUCTION APPLICATION

In production, treat validations as the user-facing layer and the database as the authority. For every `uniqueness` validation, add a unique index and handle `RecordNotUnique` where a race is realistic (sign-ups, idempotent imports). Pair `presence` with `null: false`, and associations with real foreign keys.

Keep validations cheap: a uniqueness check is a query on every save, so make sure the column is indexed. Do not call external services from a validation; that couples saving to network availability. Put context-specific rules behind `on:` or custom contexts (`valid?(:checkout)`), or into form objects, rather than stacking unrelated `if:` lambdas on the model. Prefer returning `errors.details` types in JSON APIs so clients are not coupled to English text.

Adding a validation to a model with existing data does not fix old rows: existing invalid records fail later, when someone next saves them. Back-fill or clean the data in a migration, and for large tables validate in a batched task first (`find_each` and `valid?`) before shipping the rule.

## Exercise

Write a `Product` model on an in-memory table (`name`, `price_cents`, `sku`) with these rules: name present and at most 40 characters; price an integer greater than 0; sku unique (case-insensitive) with a unique index; and a custom validation that rejects names starting with `"test"` (case-insensitive). Create one valid product, then print `full_messages` for an invalid one whose name is `"test"` followed by 40 `x` characters, whose price is `0`, and whose sku repeats the first product's sku in a different case.

### Hint

Use `validates :name, presence: true, length: { maximum: 40 }`, `numericality: { only_integer: true, greater_than: 0 }`, and `errors.add(:name, ...)` in a `validate` method. The duplicate SKU needs the first product saved first.

### Check

Exactly four messages print: the name is too long, the name cannot start with "test" (your wording), the price must be greater than 0, and "Sku has already been taken".
