---
id: active-record
title: Active Record basics
track: rails
module: 5
summary: Mapping a table to a class, CRUD, lazy relations and scopes, dirty tracking, transactions, and the errors you hit first.
related: [migrations, associations, validations, mvc-architecture]
refs:
  - [Rails Guides: Active Record Basics, https://guides.rubyonrails.org/active_record_basics.html]
  - [Rails Guides: Active Record Query Interface, https://guides.rubyonrails.org/active_record_querying.html]
  - [Rails API: ActiveRecord::Base, https://api.rubyonrails.org/classes/ActiveRecord/Base.html]
  - [Rails API: ActiveRecord::Relation, https://api.rubyonrails.org/classes/ActiveRecord/Relation.html]
version: Ruby 3.3 ; Rails 8.1 ; the positional `enum :status, {...}` syntax is required in **Rails 8.0+**
---

## 01 — CONCEPT

Active Record is Rails' object-relational mapper and the "M" in MVC. It follows the pattern of the same name: one class per table, one instance per row, one attribute per column. `class Book < ApplicationRecord` is mapped by convention to the `books` table (singular class, plural table), and the columns are discovered from the database at load time, so you do not list attributes in the class.

The point is to keep rules next to the data they govern. A `Book` knows how to find, create, validate, and update itself, so the same behaviour is reachable from a controller, a job, a console, or a test. The mapper also builds SQL for you, with bound parameters, which closes the most common SQL injection route when you use hash or placeholder conditions.

Queries return a **relation**, a lazy description of a query. `Book.where(...)` does not touch the database; the SQL runs when you iterate, call `to_a`, `first`, `count`, and similar. Relations chain, which is what makes scopes composable.

## 02 — IMPLEMENTATION

The setup below uses `ActiveRecord::Schema.define` instead of a migration file (migrations are the next lesson). In a Rails app `ApplicationRecord` is generated for you; here we declare it.

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define do
  create_table :books do |t|
    t.string  :title, null: false
    t.string  :author_name
    t.integer :pages, default: 0, null: false
    t.integer :status, default: 0, null: false
    t.timestamps
  end
end

class ApplicationRecord < ActiveRecord::Base
  self.abstract_class = true
end

class Book < ApplicationRecord
  enum :status, { draft: 0, published: 1 }
  normalizes :title, with: ->(t) { t.strip }
  scope :long, -> { where("pages >= ?", 300) }
  scope :by, ->(name) { where(author_name: name) }
end

Book.create!(title: "  Dune ", author_name: "Herbert", pages: 600, status: :published)
Book.create!(title: "Emma", author_name: "Austen", pages: 450)
Book.create!(title: "Short", author_name: "Austen", pages: 40)

puts Book.count
puts Book.first.title.inspect
puts Book.where(author_name: "Austen").order(:pages).pluck(:title).inspect
puts Book.long.by("Austen").pluck(:title).inspect
puts Book.published.count
puts Book.find_by(title: "Nope").inspect

book = Book.find_by!(title: "Emma")
book.update!(status: :published)
puts book.status
puts book.published?
puts Book.group(:status).count.inspect
puts Book.where.not(pages: 0).sum(:pages)
book.destroy
puts Book.count
```

1. `ApplicationRecord` with `abstract_class = true` has no table; all your models inherit from it, giving one place for app-wide behaviour.
2. `enum :status, { draft: 0, published: 1 }` stores an integer, and generates `published?`, `published!`, and the `Book.published` scope. Rails 8.0 removed the old keyword-argument form, so the name comes first.
3. `normalizes :title, with: ->(t) { t.strip }` (Rails 7.1+) cleans the value on assignment and in finders, so `"  Dune "` is stored as `"Dune"`.
4. `scope :long` and `scope :by` return relations; `Book.long.by("Austen")` chains them into one `WHERE`.
5. `where("pages >= ?", 300)` uses a bound placeholder. Never interpolate user input into that string.
6. `find_by` returns `nil` when nothing matches; `find_by!` and `find` raise. `update!`, `create!`, and `destroy` all run callbacks and validations; the bang variants raise on failure.

Relations are lazy, and you can prove it by counting `sql.active_record` events (the same mechanism logs every query).

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define { create_table(:books) { |t| t.string :title; t.integer :pages } }
class Book < ActiveRecord::Base; end
3.times { |i| Book.create!(title: "B#{i}", pages: i * 100) }

def queries
  n = 0
  sub = ActiveSupport::Notifications.subscribe("sql.active_record") { |*, payload| n += 1 unless payload[:name] == "SCHEMA" }
  yield
  n
ensure
  ActiveSupport::Notifications.unsubscribe(sub)
end

Book.first # warm the schema cache so only data queries are counted

puts "building the relation:  #{queries { Book.where("pages > 50").order(:pages) }}"
puts "to_a:                   #{queries { Book.where("pages > 50").to_a }}"
rel = Book.where("pages > 50")
puts "reuse after load:       #{queries { rel.to_a; rel.to_a }}"
puts "fresh each time:        #{queries { Book.where("pages > 50").to_a; Book.where("pages > 50").to_a }}"

book = Book.first
book.title = "Changed"
puts book.changed?
puts book.changes.inspect
book.save!
puts book.saved_changes.keys.inspect
```

## 03 — INTERNAL MECHANICS

When `Book` loads, Active Record asks the connection for the table's columns and builds attribute methods from them. Each column gets a type object (`:integer`, `:string`, ...) that casts values on assignment and when reading from the database. That is why `book.pages = "12"` gives `12`.

A `Relation` accumulates clauses in memory. `to_sql` builds the statement; `load` executes it once and caches the records in the relation, so a second `rel.to_a` costs nothing, as the counts above show. Writing a new relation each time re-runs the query. `create!` instantiates, runs callbacks and validations, then issues one `INSERT` inside a transaction. `save` on a changed record issues an `UPDATE` containing only the changed columns, tracked by dirty tracking (`changes`, `saved_changes`). Each `save` is wrapped in its own transaction; wrap several writes in `Book.transaction { ... }` to make them atomic, and raise `ActiveRecord::Rollback` to cancel one silently.

## 04 — COMMON MISTAKES

Two mistakes dominate. The first is assigning an attribute that does not exist, usually after a column rename or a typo.

```ruby run raises
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define { create_table(:books) { |t| t.string :title } }
class Book < ActiveRecord::Base; end

Book.new(titel: "Dune")
```

This raises `ActiveModel::UnknownAttributeError`. Fix the name; do not rescue it. The second is confusing the three lookups:

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define { create_table(:books) { |t| t.string :title } }
class Book < ActiveRecord::Base; end
Book.create!(title: "Dune")

p Book.find_by(title: "Missing")
p Book.where(title: "Missing").first

begin
  Book.find(999)
rescue ActiveRecord::RecordNotFound => e
  puts "#{e.class}: #{e.message}"
end
```

`find` raises `RecordNotFound` (which Rails renders as a 404 in a request); `find_by` and `where(...).first` return `nil`. Choose by whether absence is an error. Calling a method on the `nil` from `find_by` is the usual source of production `NoMethodError`.

> **WARNING** `update_all`, `update_column`, `delete_all`, and `delete` skip validations and callbacks. They are fast and sometimes right, but they can write data your model rules would have rejected.

## 05 — PRODUCTION APPLICATION

Most Active Record problems in production are query problems. Keep these habits: select only what you need (`pluck`, `select`), page results (`limit`/`offset` or keyset pagination), and index columns used in `where` and `order`. Use `find_each` to walk large tables in batches instead of `all.each`, which loads everything into memory. Use `exists?` rather than `count > 0`, and `size` rather than `count` on an already loaded association.

Put business rules in scopes and model methods so controllers read as sentences. Never build SQL with string interpolation; use hashes or `?` placeholders. Treat `update_all` and raw SQL as sharp tools that bypass your rules, and keep them in code paths you have reviewed. Wrap multi-record writes in `transaction`, and remember that a transaction only protects one database connection. Side effects like sending email do not roll back, so do them after commit (`after_commit`) or in a job.

Finally, read the SQL. The development log prints every statement with its timing, and `relation.to_sql` and `relation.explain` show what will run.

## Exercise

Build an in-memory `Task` model with `title` (string, not null), `done` (boolean, default false, not null), and `priority` (integer, default 0). Add a scope `open` (not done) and a scope `urgent` (priority at least 5). Create five tasks, then print the titles of `Task.open.urgent` ordered by priority descending, and the number of SQL queries (using the counter from section 02) needed to do that.

### Hint

Define scopes as `scope :open, -> { where(done: false) }`; chaining `Task.open.urgent.order(priority: :desc).pluck(:title)` builds one relation and runs one query. Warm the schema cache with `Task.first` before counting.

### Check

The printed titles contain only unfinished tasks with priority 5 or more, highest first, and the query count printed is `1`.
