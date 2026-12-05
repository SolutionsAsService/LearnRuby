---
id: ruby-tooling
title: Ruby tooling - irb, Bundler, gems, Rake, tests
track: stack
module: 4
summary: The everyday toolchain around the interpreter: irb and debug, gems and versions, Bundler and Gemfile.lock, Rake tasks, Minitest, RuboCop and version managers.
related: [classes-modules, testing, deployment, ruby-and-node]
refs:
  - [Bundler: Gemfile reference, https://bundler.io/guides/gemfile.html]
  - [Bundler: bundle exec, https://bundler.io/man/bundle-exec.1.html]
  - [Bundler: Gemfile.lock and version control, https://bundler.io/guides/faq.html]
  - [Ruby docs: Gem::Version, https://docs.ruby-lang.org/en/3.3/Gem/Version.html]
  - [Ruby docs: Gem::Requirement, https://docs.ruby-lang.org/en/3.3/Gem/Requirement.html]
  - [Ruby docs: Minitest, https://docs.ruby-lang.org/en/3.3/MiniTest.html]
  - [Ruby docs: Rake, https://ruby.github.io/rake/]
  - [Ruby docs: Kernel#require, https://docs.ruby-lang.org/en/3.3/Kernel.html#method-i-require]
  - [Ruby on Rails Guides: Debugging Rails Applications, https://guides.rubyonrails.org/debugging_rails_applications.html]
  - [Ruby: Installing Ruby, https://www.ruby-lang.org/en/documentation/installation/]
version: Ruby 3.3 (Bundler 2.5 ships with it; the sandbox also has Bundler 4.0)
---

## 01 — CONCEPT

A Ruby project is more than `ruby file.rb`. A handful of tools sit around the interpreter, and each answers one question:

- **Which Ruby?** A version manager (rbenv, asdf, mise) picks the interpreter per project.
- **Which libraries, at which versions?** RubyGems installs *gems* (packaged libraries); Bundler reads a `Gemfile`, resolves one consistent set and records it in `Gemfile.lock`.
- **How do I run repeatable chores?** Rake, a task runner whose `Rakefile` is plain Ruby.
- **Does it still work?** Minitest ships with Ruby; RSpec is the popular alternative. RuboCop is the usual style linter.
- **What is it doing right now?** `irb` for experiments, the `debug` gem for breakpoints.

Versions are the shared currency, so it helps to know how RubyGems compares them. They are not strings and not floats.

```ruby run
v = Gem::Version
puts v.new("3.10") > v.new("3.9")          # true: segment-wise numeric compare
puts "3.10" > "3.9"                        # false: plain string compare
puts v.new("3.2.0.rc1").prerelease?        # true
req = Gem::Requirement.new("~> 3.2")       # pessimistic: >= 3.2, < 4.0
%w[3.1.9 3.2.0 3.9.9 4.0.0].each { |s| puts "#{s}: #{req.satisfied_by?(v.new(s))}" }
puts Gem::Requirement.new("~> 3.2.1").satisfied_by?(v.new("3.3.0"))  # false: < 3.3
puts RUBY_VERSION
```

## 02 — IMPLEMENTATION

**irb** is the REPL. `irb` starts it, `ls obj` lists methods and `show_source Foo#bar` prints a method body. Ruby 3.3 ships irb 1.13; it has multi-line editing and `debug` to jump into the debugger. It is interactive, so there is no output to show here.

**Gemfile and lockfile.** The Gemfile states intent; Bundler writes the exact result. The block below builds a real project in a temporary directory and asks Bundler to resolve it from the gems already installed (`bundle lock --local`, no network).

```ruby run
require "tmpdir"
require "open3"

Dir.mktmpdir do |dir|
  File.write(File.join(dir, "Gemfile"), <<~GEMFILE)
    source "https://rubygems.org"
    ruby "~> 3.3"
    gem "rack", "~> 3.2"
    group :development do
      gem "rake", "~> 13.1"
    end
  GEMFILE

  _out, status = Open3.capture2e("bundle", "lock", "--local", chdir: dir)
  puts "bundle lock exit: #{status.exitstatus}"
  lock = File.read(File.join(dir, "Gemfile.lock"))
  # drop the CHECKSUMS hashes: they are long and differ per machine
  puts lock.sub(/CHECKSUMS\n(  .*\n)+\n/, "")
end
```

1. `~> 3.2` in the Gemfile is a *range*; the `rack (3.2.9)` line in `Gemfile.lock` is the one version everybody on the team and in CI will run.
2. `PLATFORMS` lists which platform variants were resolved; `DEPENDENCIES` repeats your direct requirements.
3. `BUNDLED WITH` records the Bundler that wrote the file; `RUBY VERSION` records the Ruby.

**Rake.** A `Rakefile` is Ruby with a small DSL: `task`, `desc`, `namespace`, and prerequisites after `=>`. Here a real Rakefile is written and run with the `rake` executable.

```ruby run
require "tmpdir"
require "open3"

RAKEFILE = <<~'RUBY'
  desc "Create the build directory"
  task :prepare do
    puts "prepare"
  end

  desc "Compile assets (depends on prepare)"
  task compile: :prepare do
    puts "compile"
  end

  namespace :db do
    desc "Pretend to migrate"
    task :migrate, [:version] => :prepare do |_t, args|
      puts "migrate to #{args[:version] || 'latest'}"
    end
  end

  task default: :compile
RUBY

Dir.mktmpdir do |dir|
  File.write(File.join(dir, "Rakefile"), RAKEFILE)
  [%w[rake], %w[rake -T], ["rake", "db:migrate[42]"], %w[rake compile prepare]].each do |cmd|
    out, = Open3.capture2e(*cmd, chdir: dir)
    puts "$ #{cmd.join(' ')}"
    puts out
  end
end
```

Note the last command: `prepare` ran once even though two targets depend on it. Rake runs each task at most once per invocation.

**Minitest** needs no install. `ruby -Itest test/foo_test.rb` or `rake test` runs it. RSpec (`rspec-core`, not installed here) reads like prose (`describe`/`it`/`expect`), is a separate gem, and is used by many Rails shops; Rails itself defaults to Minitest. Pick one per project.

```ruby run
require "tmpdir"
require "open3"

TEST = <<~'RUBY'
  require "minitest/autorun"

  class Money
    attr_reader :cents
    def initialize(cents) = @cents = cents
    def +(other) = Money.new(cents + other.cents)
  end

  class MoneyTest < Minitest::Test
    def test_addition
      assert_equal 350, (Money.new(100) + Money.new(250)).cents
    end

    def test_reader_is_not_a_writer
      assert_raises(NoMethodError) { Money.new(1).cents = 2 }
    end
  end
RUBY

Dir.mktmpdir do |dir|
  path = File.join(dir, "money_test.rb")
  File.write(path, TEST)
  out, status = Open3.capture2e("ruby", path, "--seed", "1")
  puts out.lines.grep(/runs,/)   # the summary line; timing lines vary, so skip them
  puts "exit: #{status.exitstatus}"
end
```

**RuboCop** is a separate gem (`gem install rubocop`; not installed in this sandbox, so nothing here is run). `rubocop -a` autocorrects safe offences, and `.rubocop.yml` tunes rules. Treat its opinions as a team style default, not as truth about correctness.

**Version managers** (not run here): `rbenv install 3.3.6 && rbenv local 3.3.6` writes `.ruby-version`; `mise use ruby@3.3.6` and `asdf install ruby 3.3.6` do the equivalent (asdf and mise can also pin Node, handy for the stack in [ruby-and-node](ruby-and-node)). The Gemfile's `ruby "~> 3.3"` line makes Bundler refuse the wrong interpreter.

**The debug gem** is bundled with Ruby 3.1+. Put `require "debug"` or the shortcut `debugger` in code, or start with `rdbg script.rb`; you get `next`, `step`, `continue`, `info`, `bt` and breakpoints. It is interactive and not run here.

## 03 — INTERNAL MECHANICS

`require "x"` searches `$LOAD_PATH`. RubyGems patches `require` so that if `x` is not found there, it finds a gem that contains `x`, *activates* it, which appends its `lib` directory to `$LOAD_PATH`, then retries. Activation also forbids a second, conflicting version of the same gem.

```ruby run
puts $LOAD_PATH.grep(/gems\/rack-/).size   # 0: rack not activated yet
require "rack"
puts $LOAD_PATH.grep(/gems\/rack-/).size   # 1: activated by require
puts Gem.loaded_specs["rack"].name
puts Gem.loaded_specs["rack"].version.to_s.split(".").first   # major only
```

`Bundler.setup` (called by `bundler/setup`, `bundle exec` and `Bundler.require`) goes further: it reads `Gemfile.lock`, **removes every gem not in the lock from the visible set**, and activates exactly the locked versions. So under Bundler, `require "other_gem"` fails even if `other_gem` is installed on the machine. `bundle exec cmd` simply sets `RUBYOPT=-rbundler/setup` and `BUNDLE_GEMFILE` and then runs `cmd`, so the command and any Ruby it spawns see the locked set. Without it, the executable `rake` on your PATH may load a different version from the one in your lock.

Rake builds a table of `Rake::Task` objects as the Rakefile loads, then walks prerequisites depth-first with an "already invoked" flag, which is why `prepare` ran once above. Minitest registers an `at_exit` hook via `minitest/autorun`, which is why a test file needs no explicit runner call.

## 04 — COMMON MISTAKES

**Comparing versions as strings.** Shown in the first block: `"3.10" > "3.9"` is false. Use `Gem::Version`.

**Requiring something not in the bundle or not installed.**

```ruby run raises
require "definitely_not_installed_gem"
```

Fix: add it to the `Gemfile`, run `bundle install`, commit the changed `Gemfile.lock`. The error is a `LoadError`; the gem name in `require` is sometimes different from the gem's name (`gem "activesupport"` is required as `"active_support"`).

**Ignoring the lockfile.** Putting `Gemfile.lock` in `.gitignore` for an application means every machine resolves its own versions. For apps, commit it. (Gem *libraries* have historically left it out because they must work with a range of dependency versions; Bundler's FAQ discusses both.)

**Running a bare command instead of `bundle exec`.** `rake` or `rspec` on its own may activate a newer gem than your lock. Use `bundle exec rake`, or rely on a binstub (`bin/rake`).

**Rescuing `LoadError` to hide a missing dependency.** Fine for an *optional* dependency, a bug for a required one:

```ruby run
begin
  require "optional_json_accelerator"
  puts "using accelerator"
rescue LoadError => e
  puts "falling back: #{e.message}"
end
```

> **WARNING** `bundle update` with no arguments re-resolves every gem within the Gemfile ranges and rewrites the lock. Prefer `bundle update rack` (one gem and its needed dependencies) and read the lockfile diff in review.

## 05 — PRODUCTION APPLICATION

- **CI** runs `bundle install` with the lock committed (`BUNDLE_FROZEN=true` or `bundle config set frozen true` makes it fail if the Gemfile and lock disagree), then `bundle exec rake` (usually tests plus RuboCop).
- **Docker images** copy `Gemfile` and `Gemfile.lock` first and run `bundle install` before copying app code, so the dependency layer is cached until the lock changes.
- **Security**: `bundle outdated` shows drift; the separate `bundler-audit` gem checks the lock against advisories (not installed here).
- **Pin the Ruby** in `.ruby-version` and the Gemfile `ruby` line, and make the Dockerfile's base image match it.
- **Rake** holds chores that must be repeatable: data backfills, `db:migrate` in Rails, release steps. Keep tasks thin and call tested classes from them.
- **Debugging in production** is not `debugger`. Use logs, error trackers and read-only consoles; never leave `debugger` calls committed.

## Exercise

Create a temporary directory from Ruby, write a `Rakefile` into it with a `greet` task taking one argument `name`, and a `default` task that invokes `greet` with no argument. Run `rake` and `rake "greet[Ada]"` with `Open3.capture2e` and print both outputs.

### Hint
Use `task :greet, [:name] do |_t, args| ... end`, default the name with `args[:name] || "world"`, and call a task from another with `Rake::Task[:greet].invoke` or just list it as a prerequisite (`task default: :greet`).

### Check
The output is `Hello, world` for plain `rake` and `Hello, Ada` for `rake "greet[Ada]"`.
