---
id: authentication
title: Authentication
track: rails
module: 6
summary: Store passwords with has_secure_password, sign users in with authenticate_by, protect API endpoints with tokens and rate limits, and see what the Rails 8 generator builds.
related: [rest-apis, controllers, validations, testing, deployment]
refs:
  - [Rails Guides: Securing Rails Applications, https://guides.rubyonrails.org/security.html]
  - [Rails API: ActiveModel::SecurePassword, https://api.rubyonrails.org/classes/ActiveModel/SecurePassword/ClassMethods.html]
  - [Rails API: ActionController::HttpAuthentication::Token, https://api.rubyonrails.org/classes/ActionController/HttpAuthentication/Token.html]
  - [Rails API: ActionController::RateLimiting, https://api.rubyonrails.org/classes/ActionController/RateLimiting/ClassMethods.html]
version: Rails 8.1 on Ruby 3.3. The bcrypt gem (3.1.22) was installed with `gem install bcrypt --no-document` to run the examples. The authentication generator is **Rails 8.0+**.
---

## 01 — CONCEPT

Authentication answers "who is this request from?"; authorization answers "what may they do?". This lesson is only the first. A web app proves identity with something the user knows (a password) and then remembers the result so the user does not type it on every request.

The rule that shapes everything else: **never store a password, store a one-way hash of it.** If the database leaks, hashes are expensive to reverse; plaintext passwords are not. Rails ships this as `has_secure_password`, which uses the `bcrypt` gem, a deliberately slow, salted hash. Remembering the result is a separate problem: the browser holds a signed cookie that points at a server-side session record, and API clients usually send a token in an `Authorization` header instead.

Rails 8 added `bin/rails generate authentication`, which writes a small, readable password-and-session system into your app. The Security guide describes it, and it is the right starting point when you do not need a third-party identity provider.

## 02 — IMPLEMENTATION

Block 1 is the core of every Rails login: a model with `has_secure_password`, a normalized email, and the two ways to check a password.

```ruby run
require "active_record"
ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define do
  create_table(:users) do |t|
    t.string :email_address, null: false
    t.string :password_digest, null: false
  end
end

class User < ActiveRecord::Base
  has_secure_password
  normalizes :email_address, with: ->(e) { e.strip.downcase }
end

ada = User.create!(email_address: " Ada@Example.com ", password: "correct horse battery")
bob = User.create!(email_address: "bob@example.com", password: "correct horse battery")

puts ada.email_address
puts ada.password_digest.start_with?("$2a$")
puts ada.password_digest.length
puts ada.password_digest == bob.password_digest
puts User.find(ada.id).password.inspect
p ada.authenticate("wrong")
p ada.authenticate("correct horse battery").equal?(ada)
p User.authenticate_by(email_address: "ADA@example.com ", password: "correct horse battery")&.id
p User.authenticate_by(email_address: "ada@example.com", password: "nope")
p User.authenticate_by(email_address: "nobody@example.com", password: "nope")
```

1. `has_secure_password` adds a virtual `password` attribute, writes a bcrypt hash into `password_digest`, and defines `authenticate`.
2. `normalizes :email_address, with: ...` strips and downcases the value on assignment and also when you query with it, so `" Ada@Example.com "` and `"ada@example.com"` are the same user.
3. The digest is 60 characters starting with `$2a$` and holds the algorithm, cost and salt. Two users with the same password get different digests, because each hash has its own salt.
4. `password` exists only on the object that set it; a record loaded from the database has `nil` there.
5. `authenticate(plain)` returns the record or `false`. `User.authenticate_by(email_address:, password:)` looks the user up and checks the password in one call, and it answers `nil` both for a wrong password and for an unknown email, so a caller cannot tell which was wrong.

Block 2 adds what `has_secure_password` deliberately leaves out. It validates presence on create, a 72-byte maximum and confirmation, but no minimum length or complexity rule.

```ruby run
require "active_record"
ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define do
  create_table(:users) do |t|
    t.string :email_address, null: false
    t.string :password_digest, null: false
  end
end

class User < ActiveRecord::Base
  has_secure_password
  validates :password, length: { minimum: 12 }, allow_nil: true
end

short = User.new(email_address: "a@example.com", password: "short")
short.valid?
p short.errors.full_messages

long = User.new(email_address: "a@example.com", password: "a" * 73, password_confirmation: "a" * 73)
long.valid?
p long.errors.full_messages

mismatch = User.new(email_address: "a@example.com", password: "long enough password", password_confirmation: "different")
mismatch.valid?
p mismatch.errors.full_messages
```

## 03 — INTERNAL MECHANICS

When you assign `password=`, Rails hashes the string with bcrypt immediately and stores the hash in `password_digest`; the plaintext is kept only in memory for validation. bcrypt is slow on purpose (cost 12 here), which makes guessing expensive for an attacker. Because bcrypt only reads the first 72 bytes, Rails rejects longer passwords instead of silently truncating them, as block 2 showed.

The reset flow in Rails is built on **signed, expiring tokens**: `has_secure_password` also defines `password_reset_token` and `find_by_password_reset_token`. The token is a signed message containing the user id and a fragment of the current digest, so changing the password invalidates every outstanding token. Block 3 runs this with a fake clock. In a real app Rails builds the verifier from the application's message verifiers; the standalone script sets `generated_token_verifier` by hand, which is the only line you would not write.

```ruby run
require "active_record"
require "active_support/testing/time_helpers"
include ActiveSupport::Testing::TimeHelpers

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define do
  create_table(:users) do |t|
    t.string :email_address
    t.string :password_digest
  end
end

class User < ActiveRecord::Base
  self.generated_token_verifier =
    ActiveSupport::MessageVerifier.new("demo-secret-not-for-production", serializer: JSON, url_safe: true)
  has_secure_password
end

user = User.create!(email_address: "ada@example.com", password: "old password 123")
token = user.password_reset_token

puts User.find_by_password_reset_token(token)&.email_address
p User.find_by_password_reset_token("garbage")

travel 16.minutes do
  p User.find_by_password_reset_token(token)
end

user.update!(password: "new password 456")
p User.find_by_password_reset_token(token)
```

The generated Rails 8 flow uses this: the Security guide says the reset link is valid for 15 minutes by default, and the output shows a token rejected after 16 minutes and after the password changed.

## 04 — COMMON MISTAKES

**Mistake 1: passing only one credential to `authenticate_by`.** It requires at least one password argument and raises `ArgumentError` otherwise.

```ruby run raises
require "active_record"
ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define do
  create_table(:users) { |t| t.string :email_address; t.string :password_digest }
end
class User < ActiveRecord::Base
  has_secure_password
end

User.authenticate_by(email_address: "ada@example.com")
```

Fix: always pass the password, and treat `nil` as failure: `User.authenticate_by(params.permit(:email_address, :password))` as the generator does.

**Mistake 2: comparing secrets with `==` or leaving an endpoint open to guessing.** For tokens you compare yourself, use `ActiveSupport::SecurityUtils.secure_compare` (constant time), and put `rate_limit` in front of login and token endpoints. The last block protects a JSON endpoint with a bearer token and a limit of 3 requests per minute.

```ruby run
require "rails"
require "action_controller/railtie"
require "rack/mock_request"

class AuthApp < Rails::Application
  config.eager_load = false
  config.secret_key_base = "x" * 64
  config.logger = Logger.new(nil)
  config.hosts.clear
  config.api_only = true
end

LIMITS = ActiveSupport::Cache::MemoryStore.new

class SecretsController < ActionController::API
  include ActionController::HttpAuthentication::Token::ControllerMethods
  before_action :authenticate
  rate_limit to: 3, within: 1.minute, store: LIMITS,
             with: -> { render json: { error: "slow down" }, status: :too_many_requests }

  def index = render(json: { secret: "42" })

  private

  def authenticate
    authenticate_or_request_with_http_token do |token, _options|
      ActiveSupport::SecurityUtils.secure_compare(token, "s3cr3t-token")
    end
  end
end

AuthApp.initialize!
AuthApp.routes.draw { get "/secret", to: "secrets#index" }

app = Rack::MockRequest.new(AuthApp)
res = app.get("/secret")
puts "#{res.status} #{res.headers["www-authenticate"]}"
puts app.get("/secret", "HTTP_AUTHORIZATION" => "Bearer wrong").status
5.times do |i|
  res = app.get("/secret", "HTTP_AUTHORIZATION" => "Bearer s3cr3t-token")
  puts "request #{i + 1}: #{res.status} #{res.body}"
end
```

The `store: LIMITS` option is explicit because this standalone controller has no app cache configured; in a generated app `rate_limit` uses the app cache by default. The two wrong requests get `401`; the valid token works three times and the fourth and fifth get `429`.

> **WARNING** Never log or print passwords, tokens or the `password_digest`. A generated app lists `:passw`, `:email`, `:secret`, `:token` and similar partial matches in `config.filter_parameters` (`config/initializers/filter_parameter_logging.rb`) so they are masked in logs; add your own names there.

## 05 — PRODUCTION APPLICATION

The Rails 8 generator is run from a real application, so these listings are **not run here**. They come from the generator templates in the installed railties 8.1 and the Security guide.

```bash
bin/rails generate authentication
bin/rails db:migrate
```

According to the guide it adds a `User` and `Session` model, a `Current` class, a `SessionsController` and `PasswordsController`, an `Authentication` concern included by `ApplicationController`, a `PasswordsMailer`, routes (`resource :session`, `resources :passwords, param: :token`), the `bcrypt` gem, and migrations for `users` (unique `email_address`, `password_digest`) and `sessions` (`user`, `ip_address`, `user_agent`). It does **not** write a sign-up flow; you build that yourself.

```ruby
# app/controllers/concerns/authentication.rb (generated, abridged)
def require_authentication
  resume_session || request_authentication
end

def resume_session
  Current.session ||= find_session_by_cookie
end

def find_session_by_cookie
  Session.find_by(id: cookies.signed[:session_id]) if cookies.signed[:session_id]
end

def start_new_session_for(user)
  user.sessions.create!(user_agent: request.user_agent, ip_address: request.remote_ip).tap do |session|
    Current.session = session
    cookies.signed.permanent[:session_id] = { value: session.id, httponly: true, same_site: :lax }
  end
end
```

```ruby
# app/controllers/sessions_controller.rb (generated, abridged)
allow_unauthenticated_access only: %i[ new create ]
rate_limit to: 10, within: 3.minutes, only: :create, with: -> { redirect_to new_session_path, alert: "Try again later." }

def create
  if user = User.authenticate_by(params.permit(:email_address, :password))
    start_new_session_for user
    redirect_to after_authentication_url
  else
    redirect_to new_session_path, alert: "Try another email address or password."
  end
end
```

Things to watch in production:

- Every controller requires login by default (`before_action :require_authentication`); public pages opt out with `allow_unauthenticated_access`.
- The session cookie is signed and `httponly`; sessions live in the database, so signing out or deleting a row revokes access immediately.
- Keep the same generic message for unknown email and wrong password, and keep `rate_limit` on `create`.
- Serve only over HTTPS (`config.force_ssl`), covered in the deployment lesson.
- Add a minimum password length yourself; the framework does not.

## Exercise

Write a `User` model with `has_secure_password` and `normalizes :email_address`, plus a validation that rejects passwords shorter than 10 characters (`allow_nil: true` so updates without a password still work). Then write a method `sign_in(email, password)` that returns the user or `nil` using `authenticate_by`.

### Hint

`validates :password, length: { minimum: 10 }, allow_nil: true` for the rule, and `User.authenticate_by(email_address: email, password: password)` for the lookup. Remember bcrypt must be installed.

### Check

Creating a user with password `"short"` fails with `Password is too short (minimum is 10 characters)`; creating one with `"a long enough one"` works; `sign_in(" ADA@x.com ", "a long enough one")` returns the user and `sign_in("ada@x.com", "wrong")` returns `nil`.
