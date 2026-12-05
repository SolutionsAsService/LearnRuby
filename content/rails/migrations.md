---
id: migrations
title: Migrations
track: rails
module: 5
summary: Versioned, reversible schema changes: `change` vs `up`/`down`, how Rails tracks applied versions, and what makes a migration irreversible.
related: [active-record, associations, validations]
refs:
  - [Rails Guides: Active Record Migrations, https://guides.rubyonrails.org/active_record_migrations.html]
  - [Rails API: ActiveRecord::Migration, https://api.rubyonrails.org/classes/ActiveRecord/Migration.html]
  - [Rails API: ActiveRecord::MigrationContext, https://api.rubyonrails.org/classes/ActiveRecord/MigrationContext.html]
version: Ruby 3.3 ; Rails 8.1
---

## 01 — CONCEPT

A schema changes over time: tables are added, columns renamed, indexes created. Doing that by hand on every developer machine and production database leads to drift. Migrations solve this by describing each change as a small Ruby class with a timestamp version, applied in order, and recorded in the database so each one runs exactly once per database.

A migration is source code, so it is reviewed, committed, and run in CI like anything else. The version (for example `20261205103000`) comes from the file name `20261205103000_add_isbn_to_books.rb`. Rails stores applied versions in the `schema_migrations` table. `bin/rails db:migrate` runs every file whose version is missing from that table and then dumps the resulting structure to `db/schema.rb` (or `db/structure.sql`), which new environments load directly instead of replaying history.

Each class inherits from `ActiveRecord::Migration[8.1]`. The bracketed number pins the behaviour of defaults to that Rails version, so upgrading Rails does not silently change what an old migration does.

## 02 — IMPLEMENTATION

Two migration files, written to a temporary directory so a real `MigrationContext` (the object `db:migrate` uses) can run them against in-memory SQLite.

```ruby run
require "active_record"
require "tmpdir"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
conn = ActiveRecord::Base.connection

Dir.mktmpdir do |dir|
  File.write("#{dir}/20260101000000_create_books.rb", <<~RUBY)
    class CreateBooks < ActiveRecord::Migration[8.1]
      def change
        create_table :books do |t|
          t.string :title, null: false
          t.integer :pages
          t.timestamps
        end
        add_index :books, :title, unique: true
      end
    end
  RUBY

  File.write("#{dir}/20260102000000_add_isbn_to_books.rb", <<~RUBY)
    class AddIsbnToBooks < ActiveRecord::Migration[8.1]
      def change
        add_column :books, :isbn, :string
        add_index :books, :isbn
      end
    end
  RUBY

  ctx = ActiveRecord::MigrationContext.new(dir)
  puts "version before: #{ctx.current_version}"

  ctx.migrate
  puts "version after:  #{ctx.current_version}"
  puts "columns: #{conn.columns(:books).map(&:name).inspect}"
  puts "indexes: #{conn.indexes(:books).map { |i| [i.columns, i.unique] }.inspect}"
  puts "applied: #{ctx.get_all_versions.inspect}"

  ctx.rollback
  puts "after rollback: #{ctx.current_version}, columns #{conn.columns(:books).map(&:name).inspect}"

  ctx.migrate(0)
  puts "table exists after migrating to 0: #{conn.table_exists?(:books)}"
end
```

1. The two heredocs are the files a generator such as `bin/rails g migration AddIsbnToBooks isbn:string` would create; the class name must match the camel-cased file name after the timestamp.
2. `def change` holds **forward** instructions only. `create_table`, `add_column`, and `add_index` know their own inverse, so Rails can roll them back without extra code.
3. `t.string :title, null: false` plus `unique: true` on the index pushes integrity into the database, where validations alone cannot guarantee it.
4. `ctx.migrate` applies pending versions in order and records each in `schema_migrations`; `ctx.rollback` reverses only the latest one.
5. `ctx.migrate(0)` moves to version 0, reverting everything, which is how `db:migrate VERSION=0` behaves.

When `change` cannot express the reverse, say so explicitly with `reversible`, or write `up` and `down`.

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
conn = ActiveRecord::Base.connection

class CreateUsers < ActiveRecord::Migration[8.1]
  def change
    create_table :users do |t|
      t.string :email, null: false
      t.string :name
    end
    change_column_default :users, :name, from: nil, to: "anonymous"
    reversible do |dir|
      dir.up   { execute "INSERT INTO users (email) VALUES ('seed@example.com')" }
      dir.down { } # nothing to undo: the table disappears with the rollback
    end
  end
end

CreateUsers.new.migrate(:up)
puts conn.select_value("SELECT name FROM users").inspect
puts conn.columns(:users).map { |c| [c.name, c.default] }.inspect

CreateUsers.new.migrate(:down)
puts conn.table_exists?(:users)
```

## 03 — INTERNAL MECHANICS

When a migration runs `up`, `method_missing` on the migration forwards methods like `create_table` to the connection's schema statements, printing progress when `verbose` is true. When it runs `down`, Rails wraps the migration in a **command recorder**: it replays `change` while recording each call, inverts each recorded command (`create_table` becomes `drop_table`, `add_column` becomes `remove_column`), and executes the inverses in reverse order. A command with no known inverse raises `ActiveRecord::IrreversibleMigration` before anything changes.

The `MigrationContext` compares file versions against `schema_migrations`, builds the list of pending migrations, and runs each in a transaction when the database supports transactional DDL (SQLite and PostgreSQL do; MySQL does not). That is why a failed migration on PostgreSQL leaves no half-applied state, while on MySQL it can.

On databases that support advisory locks (PostgreSQL, MySQL), Rails takes one while migrating so two deploys cannot run migrations at once. Finally, `db:migrate` rewrites `db/schema.rb` from the live database, so the committed schema is derived data: edit migrations, not the dump.

## 04 — COMMON MISTAKES

The common mistake is a destructive or irreversible step inside `change`. Raw SQL via `execute`, and `remove_column` without a type, cannot be inverted.

```ruby run raises
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false

class BackfillSlugs < ActiveRecord::Migration[8.1]
  def change
    execute "SELECT 1"
  end
end

BackfillSlugs.new.migrate(:down)
```

`ActiveRecord::IrreversibleMigration` is raised: "This migration uses execute, which is not automatically reversible." The fix is `reversible do |dir| dir.up { ... } dir.down { ... } end`, or `up`/`down` methods, or a deliberate `raise ActiveRecord::IrreversibleMigration` in `down` when going back is truly impossible. Likewise write `remove_column :books, :pages, :integer` so the type is available to the inverse.

Another repeated error is referencing an application model inside a migration. The model may change or be deleted later, which breaks old migrations. Use SQL, or define a small throwaway class inside the migration:

```ruby run
require "active_record"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false

class AddSlugToPosts < ActiveRecord::Migration[8.1]
  class MigrationPost < ActiveRecord::Base
    self.table_name = "posts"
  end

  def change
    create_table(:posts) { |t| t.string :title }
    MigrationPost.reset_column_information
    MigrationPost.create!(title: "Hello World")
    add_column :posts, :slug, :string
    MigrationPost.reset_column_information
    MigrationPost.find_each { |p| p.update!(slug: p.title.parameterize) }
  end
end

AddSlugToPosts.new.migrate(:up)
puts AddSlugToPosts::MigrationPost.pluck(:slug).inspect
```

`reset_column_information` makes the class re-read columns after the schema changed mid-migration.

> **WARNING** Never edit a migration that has already run in a shared environment. Other databases will not re-run it and will silently diverge. Write a new migration that changes the result.

## 05 — PRODUCTION APPLICATION

In production the question is not "does it migrate?" but "does it migrate while the old code is still serving traffic?". A deploy usually runs `db:migrate` and rolls code out gradually, so for a moment both old and new code face the new schema. Make migrations backward compatible: add a nullable column first, deploy code that writes it, backfill, then add `NOT NULL` in a later release. Removing a column is a two-step: ship code that ignores it (`self.ignored_columns += ["col"]`), then drop it.

Be careful about lock time. Adding an index to a large table can block writes on some databases; PostgreSQL supports `algorithm: :concurrently` (with `disable_ddl_transaction!`) for that reason. Keep data backfills out of schema migrations when they are large: run them in a job or a separate, batched task. Review `db/schema.rb` in every pull request, since it is the readable summary of what the migration actually did. Use `bin/rails db:migrate:status` to see which versions are applied in an environment, and give migrations that cannot be undone an explicit `down` that raises, so a rollback fails fast rather than half-works.

## Exercise

Write two migration classes in a temp directory (as in section 02): the first creates `articles` with a non-null `title` and a `published_at` datetime; the second adds a `slug` string with a unique index. Run both through a `MigrationContext`, print the index list for `articles`, roll back once, and print whether the `slug` column still exists.

### Hint

File names need timestamp prefixes (`20260301000000_create_articles.rb`, `20260302000000_add_slug_to_articles.rb`), and the class name must match the rest of the file name. Use `conn.column_exists?(:articles, :slug)`.

### Check

After `migrate` the indexes list includes `[["slug"], true]`; after `rollback` `column_exists?` prints `false` while the table `articles` still exists.
