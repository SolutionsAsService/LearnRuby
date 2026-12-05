---
id: associations
title: Associations
track: rails
module: 5
summary: belongs_to, has_many and has_many :through, how foreign keys back them, and how to measure and remove N+1 queries with a counted query log.
related: [active-record, migrations, validations]
refs:
  - [Rails Guides: Active Record Associations, https://guides.rubyonrails.org/association_basics.html]
  - [Rails Guides: Eager Loading Associations, https://guides.rubyonrails.org/active_record_querying.html#eager-loading-associations]
  - [Rails API: ActiveRecord::Associations::ClassMethods, https://api.rubyonrails.org/classes/ActiveRecord/Associations/ClassMethods.html]
version: Ruby 3.3 ; Rails 8.1
---

## 01 — CONCEPT

Tables relate through foreign keys: `posts.author_id` points at `authors.id`. Associations are the Ruby side of that relation. They give a record methods to reach related rows (`author.posts`, `post.author`), to create them with the key filled in, and to keep the two sides consistent when one is deleted.

The core macros come in pairs. `belongs_to` goes on the model that holds the foreign key; `has_many` (or `has_one`) goes on the model that is referred to. `has_many :through` links two models via a join model, which is how many-to-many is expressed (`posts` to `tags` through `taggings`). Choosing a side is not stylistic: the side with the column is `belongs_to`.

Associations are lazy: reading `post.author` runs a query when you first ask. That convenience is also the main performance trap. Loop over 100 posts and read each author, and you run one query for the posts plus 100 for the authors: the **N+1 problem**. Understanding it, measuring it, and fixing it with eager loading is half of this lesson.

## 02 — IMPLEMENTATION

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Base.belongs_to_required_by_default = true # Rails apps get this from load_defaults

ActiveRecord::Schema.define do
  create_table(:authors) { |t| t.string :name, null: false }
  create_table(:posts) do |t|
    t.references :author, null: false, foreign_key: true
    t.string :title, null: false
  end
  create_table(:tags) { |t| t.string :name, null: false }
  create_table(:taggings) do |t|
    t.references :post, null: false, foreign_key: true
    t.references :tag,  null: false, foreign_key: true
  end
end

class Author < ActiveRecord::Base
  has_many :posts, dependent: :destroy
end

class Post < ActiveRecord::Base
  belongs_to :author
  has_many :taggings, dependent: :destroy
  has_many :tags, through: :taggings
end

class Tag < ActiveRecord::Base
  has_many :taggings, dependent: :destroy
  has_many :posts, through: :taggings
end

class Tagging < ActiveRecord::Base
  belongs_to :post
  belongs_to :tag
end

ann = Author.create!(name: "Ann")
post = ann.posts.create!(title: "Hello")
post.tags << Tag.create!(name: "ruby")
post.tags.create!(name: "rails")

puts post.author.name
puts post.tags.map(&:name).sort.inspect
puts Tag.find_by(name: "ruby").posts.map(&:title).inspect
puts ann.posts.size
puts post.taggings.count

ann.destroy
puts [Author.count, Post.count, Tagging.count, Tag.count].inspect
```

1. `t.references :author, null: false, foreign_key: true` creates `author_id`, an index on it, and a database-level foreign key. The association macros do not create any of that; the schema does.
2. `has_many :posts, dependent: :destroy` on `Author` declares what happens to children when the author is destroyed: each post is loaded and destroyed (running its callbacks).
3. `belongs_to :author` on `Post` is required by default in Rails apps: saving a post without an author fails validation with "Author must exist". The standalone script sets the option that `load_defaults` normally sets.
4. `has_many :tags, through: :taggings` reads and writes tags via the join table. `post.tags << tag` inserts a `Tagging` row; `post.tags.create!` creates the tag and the row.
5. `ann.posts.create!(title: ...)` builds the post with `author_id` already set.
6. The last line: destroying `ann` cascades to her posts and their taggings, but the shared `Tag` rows survive, because `Post` destroys only its `taggings`.

Now the N+1 problem, measured. The counter subscribes to Rails' own `sql.active_record` notification, the same event that writes the development log.

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define do
  create_table(:authors) { |t| t.string :name }
  create_table(:posts) { |t| t.references :author; t.string :title }
end
class Author < ActiveRecord::Base; has_many :posts; end
class Post < ActiveRecord::Base; belongs_to :author, optional: true; end

5.times { |i| a = Author.create!(name: "A#{i}"); 2.times { |j| a.posts.create!(title: "P#{i}#{j}") } }

def queries
  n = 0
  sub = ActiveSupport::Notifications.subscribe("sql.active_record") { |*, payload| n += 1 unless payload[:name] == "SCHEMA" }
  yield
  n
ensure
  ActiveSupport::Notifications.unsubscribe(sub)
end

Post.first # warm the schema cache

puts "posts: #{Post.count}"
puts "lazy loading (N+1): #{queries { Post.all.each { |p| p.author.name } }}"
puts "includes:           #{queries { Post.includes(:author).each { |p| p.author.name } }}"
puts "preload:            #{queries { Post.preload(:author).each { |p| p.author.name } }}"
puts "eager_load (JOIN):  #{queries { Post.eager_load(:author).each { |p| p.author.name } }}"
```

## 03 — INTERNAL MECHANICS

An association is a proxy object, not an array. `ann.posts` returns a `CollectionProxy` wrapping a relation scoped to `author_id = ann.id`. It stays unloaded until needed, so `size` can use a `COUNT` query, while `load` or iteration fetches the rows and caches them on the owner.

Reading `post.author` runs `SELECT ... WHERE id = ? LIMIT 1` and caches the result on the instance. The cache is per record, not shared between records, which is exactly why the loop above runs one query per post.

Eager loading fixes that by preparing the cache in bulk. `preload` always runs a separate query for the parents and one for the children (`WHERE id IN (...)`), so two queries in total, however many posts. `eager_load` uses a single `LEFT OUTER JOIN`, which also lets you filter on the association. `includes` picks between them: it preloads unless your conditions reference the association's table, when it switches to a join.

Writes follow the same keys. `ann.posts.create!` sets the foreign key before inserting; `dependent:` decides what `destroy` does to children, and the foreign key constraint in the database is the last line of defence.

## 04 — COMMON MISTAKES

First, a child without its parent. With required `belongs_to`, Rails refuses the save before the database does.

```ruby run raises
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Base.belongs_to_required_by_default = true
ActiveRecord::Schema.define do
  create_table(:authors) { |t| t.string :name }
  create_table(:posts) { |t| t.references :author, null: false; t.string :title }
end
class Author < ActiveRecord::Base; has_many :posts; end
class Post < ActiveRecord::Base; belongs_to :author; end

Post.create!(title: "Orphan")
```

This raises `ActiveRecord::RecordInvalid: Validation failed: Author must exist`. Fix it by creating the post through its parent (`author.posts.create!`) or passing `author:`.

Second, deleting a parent with no `dependent:` option leaves the database to object. You can also make accidental N+1 loops fail in development with `strict_loading`:

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define do
  create_table(:authors) { |t| t.string :name }
  create_table(:posts) { |t| t.references :author, foreign_key: true; t.string :title }
end
class Author < ActiveRecord::Base; has_many :posts; end
class Post < ActiveRecord::Base; belongs_to :author, optional: true; end

ann = Author.create!(name: "Ann")
ann.posts.create!(title: "Hello")

begin
  ann.destroy
rescue ActiveRecord::InvalidForeignKey => e
  puts "destroy without dependent: #{e.class}"
end

begin
  Post.strict_loading.first.author
rescue ActiveRecord::StrictLoadingViolationError => e
  puts "strict_loading: #{e.class}"
end

puts Post.strict_loading.includes(:author).first.author.name
```

> **WARNING** `dependent: :delete_all` and `:delete` skip callbacks on the children, and `dependent: :destroy` on a large collection loads every child into memory. Choose the option deliberately, and index the foreign key.

## 05 — PRODUCTION APPLICATION

The N+1 query is the most common performance bug in Rails apps. Find it by reading the development log for repeated, near-identical `SELECT`s, or by turning on strict loading: `config.active_record.strict_loading_by_default = true` (all records) or `has_many :posts, strict_loading: true` (one association) so accidents raise in development and tests. The Bullet gem and APM tools flag the same pattern from outside.

Add `includes` (or `preload`) in the controller or scope that knows what the view will render, not inside the view. Use `eager_load` when you filter by the association. Do not eager load what you do not read: it costs memory. For counts, use a counter cache (`belongs_to :author, counter_cache: true`) or an aggregate query, not `author.posts.size` in a loop.

Keep the database honest. Use foreign keys, `null: false` on required references, and unique indexes on join tables. Always pair a `has_many` with an indexed foreign key: without the index, every association read scans the table. Choose `dependent:` consciously, and for large trees move deletion into a background job.

## Exercise

Create `Team` and `Member` models (`members.team_id`, required), seed 3 teams with 4 members each, and print a table of team name and member count. Print the number of queries for three versions: looping over `Team.all` calling `team.members.size`, the same with `Team.includes(:members)`, and a single `Team.left_joins(:members).group("teams.name").count("members.id")`.

### Hint

Reuse the `queries` helper from section 02 and warm the schema cache first. With a loaded association, `size` uses the loaded records instead of a `COUNT`.

### Check

The three counts print as `4`, `2`, and `1`; all three versions give the same per-team totals of `4`.
