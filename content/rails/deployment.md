---
id: deployment
title: Deploying Rails
track: rails
module: 6
summary: Package a Rails app in the generated Dockerfile, ship it with Kamal, and verify the environment, secrets and /up health check that production depends on.
related: [background-jobs, action-cable, caching, authentication, testing]
refs:
  - [Rails Guides: Getting Started (Deploying to production with Kamal), https://guides.rubyonrails.org/getting_started.html]
  - [Rails Guides: Configuring Rails Applications, https://guides.rubyonrails.org/configuring.html]
  - [Rails Guides: The Asset Pipeline, https://guides.rubyonrails.org/asset_pipeline.html]
  - [Rails API: Rails::HealthController, https://api.rubyonrails.org/classes/Rails/HealthController.html]
version: Rails 8.1 on Ruby 3.3. Dockerfile and Kamal listings come from the generator templates in the installed railties 8.1.4.1; Kamal itself is Rails 8.0+ default tooling and is **not installed or run here**.
---

## 01 — CONCEPT

"It works on my machine" fails in production for boring reasons: a different Ruby, a missing system library, a secret nobody set, a database nobody migrated, assets nobody compiled. **Deploying** is the discipline of making all of those explicit and repeatable.

The modern shape has three layers. A **container image** (from a Dockerfile) bundles Ruby, gems, code and compiled assets, so every server runs the same thing. A **deploy tool** builds and pushes it and swaps the running containers; Rails 8 generates a `config/deploy.yml` for **Kamal** for this. A **health check** lets the tool ask the app "are you alive?" before sending traffic.

Everything environment-specific, most importantly secrets, comes from **outside** the image, through environment variables. The image is the same in staging and production; configuration is what differs. That is the idea to hold on to through the rest of the lesson.

## 02 — IMPLEMENTATION

The Rails 8 generator writes a production Dockerfile. This is an **abridged** copy (SQLite, no Node) from the template shipped in the installed railties 8.1.4.1; your generated file is the one to read. **It is not run here.**

```bash
# syntax=docker/dockerfile:1
ARG RUBY_VERSION=3.3.6
FROM docker.io/library/ruby:$RUBY_VERSION-slim AS base
WORKDIR /rails
RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y curl libjemalloc2 libvips sqlite3 && \
    ln -s /usr/lib/$(uname -m)-linux-gnu/libjemalloc.so.2 /usr/local/lib/libjemalloc.so && \
    rm -rf /var/lib/apt/lists /var/cache/apt/archives
ENV RAILS_ENV="production" \
    BUNDLE_DEPLOYMENT="1" \
    BUNDLE_PATH="/usr/local/bundle" \
    BUNDLE_WITHOUT="development" \
    LD_PRELOAD="/usr/local/lib/libjemalloc.so"

FROM base AS build
RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y build-essential git pkg-config libyaml-dev && \
    rm -rf /var/lib/apt/lists /var/cache/apt/archives
COPY Gemfile Gemfile.lock ./
RUN bundle install
COPY . .
RUN SECRET_KEY_BASE_DUMMY=1 ./bin/rails assets:precompile

FROM base
RUN groupadd --system --gid 1000 rails && \
    useradd rails --uid 1000 --gid 1000 --create-home --shell /bin/bash
USER 1000:1000
COPY --chown=rails:rails --from=build "${BUNDLE_PATH}" "${BUNDLE_PATH}"
COPY --chown=rails:rails --from=build /rails /rails
ENTRYPOINT ["/rails/bin/docker-entrypoint"]
EXPOSE 80
CMD ["./bin/thrust", "./bin/rails", "server"]
```

1. `FROM ... AS base`, `AS build` and the final `FROM base` are a **multi-stage build**: compilers and git live only in `build`; the final image copies the finished gems and app, so it is smaller and has less to attack.
2. `ENV RAILS_ENV="production"` and `BUNDLE_WITHOUT="development"` bake in production mode and leave development gems out.
3. `SECRET_KEY_BASE_DUMMY=1 ./bin/rails assets:precompile` compiles assets at build time without the real secret, which must never be in the image. The secret-key blocks in section 04 run this behaviour.
4. `USER 1000:1000` runs the app as a non-root user.
5. The `bin/docker-entrypoint` script, per the template, runs `./bin/rails db:prepare` when the command is the Rails server, so the database is created or **migrated at start-up** before traffic arrives.
6. `curl` is installed because, per a comment in the generator, Kamal's default health check needs it.

Kamal reads `config/deploy.yml`. Again abridged from the template, and **not run here**:

```yaml
service: myapp
image: myapp

servers:
  web:
    - 192.168.0.1
  # job:
  #   hosts:
  #     - 192.168.0.1
  #   cmd: bin/jobs

proxy:
  ssl: true
  host: app.example.com

registry:
  server: ghcr.io
  username: your-user
  password:
    - KAMAL_REGISTRY_PASSWORD

env:
  secret:
    - RAILS_MASTER_KEY
  clear:
    SOLID_QUEUE_IN_PUMA: true

volumes:
  - "myapp_storage:/rails/storage"
asset_path: /rails/public/assets
builder:
  arch: amd64
```

```bash
# .kamal/secrets  (safe to commit: it only references where secrets come from)
KAMAL_REGISTRY_PASSWORD=$KAMAL_REGISTRY_PASSWORD
RAILS_MASTER_KEY=$(cat config/master.key)
```

```bash
export KAMAL_REGISTRY_PASSWORD=your-access-token
bin/kamal setup      # first time: provisions the server and deploys
bin/kamal deploy     # every later release
bin/kamal console    # a production Rails console
```

The commands are the ones the Getting Started guide uses. `secret` entries come from `.kamal/secrets` and reach the container as environment variables; `clear` entries are plain values. The template's comment says to move job processing to its own machine (the `job:` block) once you use several servers.

## 03 — INTERNAL MECHANICS

At boot, Rails picks its environment from `RAILS_ENV`, then `RACK_ENV`, then falls back to `development`. That one string decides which `config/environments/*.rb` loads: caching, eager loading, error pages, logging and SSL all follow from it. Block 1 shows the resolution order.

```ruby run
require "rbconfig"

cases = [
  { "RAILS_ENV" => "production", "RACK_ENV" => "staging" },
  { "RAILS_ENV" => nil, "RACK_ENV" => "staging" },
  { "RAILS_ENV" => nil, "RACK_ENV" => nil }
]
cases.each do |env|
  out = IO.popen(env, [RbConfig.ruby, "-rrails", "-e", "puts Rails.env"], &:read).strip
  puts "RAILS_ENV=#{env["RAILS_ENV"].inspect} RACK_ENV=#{env["RACK_ENV"].inspect} -> #{out}"
end
```

`RAILS_ENV` wins over `RACK_ENV`, and with neither set the answer is `development`: a container that forgets the variable boots in development mode. The Dockerfile bakes `RAILS_ENV` in for exactly this reason.

The health check is a route Rails generates in every new app: `get "up" => "rails/health#show"`. Its comment in the template says it returns `200` if the app boots with no exceptions, otherwise `500`, for load balancers and uptime monitors. Block 2 mounts it and asks.

```ruby run
require "rails"
require "action_controller/railtie"
require "rack/mock_request"

class ProdApp < Rails::Application
  config.eager_load = false
  config.secret_key_base = "x" * 64
  config.logger = Logger.new(nil)
  config.hosts.clear
  config.api_only = true
end

ProdApp.initialize!
ProdApp.routes.draw { get "up" => "rails/health#show", as: :rails_health_check }

res = Rack::MockRequest.new(ProdApp).get("/up")
puts res.status
puts res.content_type
puts res.body.include?("green")
```

It answers `200` with a tiny HTML page whose background is green. The check proves the process booted and can answer; it does not prove the database is reachable, so keep it cheap and add a deeper `/ready` route of your own if you need one.

## 04 — COMMON MISTAKES

**Mistake 1: production without a secret key.** Rails signs cookies and tokens with `secret_key_base`. In production it must come from `config/credentials.yml.enc` (unlocked by `RAILS_MASTER_KEY`) or from the `SECRET_KEY_BASE` environment variable. When it is missing, the app refuses to boot:

```ruby run raises
ENV["RAILS_ENV"] = "production"
require "rails"
require "action_controller/railtie"

class ProdApp < Rails::Application
  config.eager_load = false
  config.logger = Logger.new(nil)
  config.hosts.clear
  config.api_only = true
end

ProdApp.initialize!
puts ProdApp.secret_key_base
```

Fix: supply the secret from outside the image. For build steps that boot the app but do not need real secrets (like `assets:precompile`), use `SECRET_KEY_BASE_DUMMY`:

```ruby run
ENV["RAILS_ENV"] = "production"
ENV["SECRET_KEY_BASE_DUMMY"] = "1"
require "rails"
require "action_controller/railtie"

class ProdApp < Rails::Application
  config.eager_load = false
  config.logger = Logger.new(nil)
  config.hosts.clear
  config.api_only = true
end

ProdApp.initialize!
puts Rails.env
puts ProdApp.secret_key_base.length
```

The dummy key is for build time only; a running container must have the real one.

**Mistake 2: forgetting to run migrations at release.** The new code expects a column the old database does not have, and the first request that touches it returns `500`. The generated `docker-entrypoint` runs `db:prepare` at start, which covers the common case; if you run several containers against one database, make sure only one release step migrates, and write migrations that are safe while old code still runs (add columns before using them, remove them in a later release).

> **WARNING** Never put `config/master.key`, `.env` files or real secrets in the Docker image or in git. The master key lives in your secret store (`.kamal/secrets` reads it from the file locally); the image only receives it at run time.

## 05 — PRODUCTION APPLICATION

A checklist to run before the first real deploy, each item tied to something above:

- **`RAILS_ENV=production`** set (the Dockerfile does it) and `config.eager_load` on, so errors in autoloading show at boot and not on the first request.
- **Secrets** from the environment: `RAILS_MASTER_KEY` or `SECRET_KEY_BASE`, database credentials, API keys. Make sure the boot failure shown in section 04 happens in staging, not production.
- **Assets** compiled at image build time (`assets:precompile`), and `asset_path` bridging old and new fingerprints in Kamal so in-flight pages do not 404.
- **Migrations** run at release (`db:prepare` in the entrypoint) with backward-compatible schema changes.
- **HTTPS.** The production template turns on `config.assume_ssl` and `config.force_ssl` (the Kamal `proxy.ssl` setting needs both), with a commented line that excludes `/up` from the redirect so health checks over plain HTTP are not bounced.
- **Health check route** `/up`, and `config.silence_healthcheck_path = "/up"` (in the template) so probes do not flood the logs.
- **Logs to STDOUT** (the template does this), so the platform collects them.
- **Persistent storage.** SQLite files and uploads must live on a `volumes:` entry, or they vanish with the container.
- **Jobs, cable, cache.** Decide where jobs run (`job:` role or in Puma) and use cross-process adapters, as covered in the earlier lessons.

What was run here is the environment resolution, the `/up` response and the secret-key behaviour; the Docker and Kamal parts were not. Rehearse a real deploy in staging first.

## Exercise

Write a Ruby script that boots a tiny Rails app in the production environment with `SECRET_KEY_BASE_DUMMY=1`, draws the `/up` health route, and prints the status code of `GET /up` and `GET /missing`.

### Hint

Combine blocks 2 and 4's setup: set `ENV["RAILS_ENV"]` and `ENV["SECRET_KEY_BASE_DUMMY"]` before `require "rails"`, drop `config.secret_key_base`, and use `Rack::MockRequest`.

### Check

The script prints `200` for `/up` and `404` for `/missing`.
