---
id: controllers
title: Controllers
track: rails
module: 5
summary: Actions, params, strong parameters with params.expect, filters, rendering, redirects and rescue_from, run through Rack::MockRequest.
related: [routing, mvc-architecture, views, rest-apis]
refs:
  - [Rails Guides: Action Controller Overview, https://guides.rubyonrails.org/action_controller_overview.html]
  - [Rails Guides: Layouts and Rendering in Rails, https://guides.rubyonrails.org/layouts_and_rendering.html]
  - [Rails API: ActionController::Parameters, https://api.rubyonrails.org/classes/ActionController/Parameters.html]
version: Ruby 3.3 ; Rails 8.1 ; `params.expect` is **Rails 8.0+**
---

## 01 — CONCEPT

A controller is a class whose public methods are *actions*. The router picks an action; the controller reads the request (`params`, `request.headers`, cookies), calls into models, and produces exactly one response: a rendered body, a redirect, or a bare status. Its job is coordination. It should translate HTTP into method calls and the result back into HTTP, and nothing else.

Two base classes matter. `ActionController::Base` includes the full stack: views, layouts, helpers, cookies, flash, CSRF protection (enabled for new apps by default). `ActionController::API` is a slimmer base for JSON services without view rendering or cookie handling; new apps created with `--api` inherit from it. Both share the same params, filters, and rendering of `json:`.

The security centre of a controller is **strong parameters**. Request data arrives as an `ActionController::Parameters` object that refuses to be used for mass assignment until you say which keys you accept. This stops a client from adding `admin=true` to a form post. Rails 8.0 added `params.expect`, which combines `require` and `permit` and returns a 400 for malformed input rather than a 500.

## 02 — IMPLEMENTATION

```ruby run
require "action_controller"
require "rack/mock_request"

class ArticlesController < ActionController::API
  before_action :authenticate, only: :create
  around_action :tag_response

  def index
    render json: [{ id: 1, title: "First" }]
  end

  def create
    attrs = params.expect(article: [:title, { tags: [] }])
    render json: attrs, status: :created
  end

  def old
    redirect_to "/articles", status: :moved_permanently
  end

  def gone
    head :gone
  end

  private

  def authenticate
    head :unauthorized unless request.headers["Authorization"] == "Bearer s3cret"
  end

  def tag_response
    yield
    response.set_header("X-Handled-By", "#{controller_name}##{action_name}")
  end
end

routes = ActionDispatch::Routing::RouteSet.new
routes.draw do
  resources :articles, only: %i[index create]
  get "old",  to: "articles#old"
  get "gone", to: "articles#gone"
end

req = Rack::MockRequest.new(routes)

r = req.get("/articles")
p [r.status, r.body, r.headers["x-handled-by"]]

r = req.post("/articles", params: { article: { title: "T" } })
p [r.status, r.body]

auth = { "HTTP_AUTHORIZATION" => "Bearer s3cret" }
r = req.post("/articles", auth.merge(params: { article: { title: "T", admin: true, tags: %w[a b] } }))
p [r.status, r.body]

r = req.get("/old")
p [r.status, r.headers["location"]]

r = req.get("/gone")
p [r.status, r.body]
```

1. `before_action :authenticate, only: :create` runs a private method first. Calling `head :unauthorized` there **renders**, which halts the chain: `create` never runs (second request: `401`, empty body).
2. `around_action :tag_response` wraps every action; code after `yield` runs once the action has finished, here adding a header.
3. `params.expect(article: [:title, { tags: [] }])` requires an `article` hash and keeps only `title` and an array `tags`. The `admin: true` key sent in the third request is silently dropped.
4. `render json: attrs, status: :created` serialises the permitted parameters with status 201. Only one render or redirect per action; a second raises `AbstractController::DoubleRenderError`.
5. `redirect_to "/articles", status: :moved_permanently` sets `Location` and a 301. The default redirect status is 302.
6. `head :gone` sends only a status line and headers.

Handling errors in one place keeps actions short. `rescue_from` maps an exception class to a response.

```ruby run
require "action_controller"
require "rack/mock_request"

class NotFound < StandardError; end

class WidgetsController < ActionController::API
  rescue_from NotFound do |e|
    render json: { error: e.message }, status: :not_found
  end

  rescue_from ActionController::ParameterMissing do |e|
    render json: { error: e.message }, status: :bad_request
  end

  def show
    raise NotFound, "widget #{params[:id]} does not exist"
  end

  def create
    render json: params.expect(widget: [:name]), status: :created
  end
end

routes = ActionDispatch::Routing::RouteSet.new
routes.draw { resources :widgets, only: %i[show create] }
req = Rack::MockRequest.new(routes)

r = req.get("/widgets/7")
p [r.status, r.body]

r = req.post("/widgets", params: { oops: 1 })
p [r.status, r.body]
```

## 03 — INTERNAL MECHANICS

For each request Rails instantiates the controller, then `process(action)` walks an ordered callback chain built from `before_action`, `around_action`, and `after_action`. If a before callback renders or redirects, the chain stops (`performed?` becomes true). `ActionController::Metal` holds the response, and modules mixed into `Base` or `API` add rendering, params wrapping (JSON bodies appear under a key named after the controller), instrumentation, and `rescue_from` handling.

`params` merges path parameters, the query string, and the parsed body into one `ActionController::Parameters`. Values are strings unless the body was JSON. The object tracks a `permitted?` flag. `permit`/`expect` return a new, permitted object; `to_h` on an unpermitted one raises. What Rails does with *unpermitted keys* depends on `config.action_controller.action_on_unpermitted_parameters`: it logs by default in development and test, ignores in production, and can be set to `:raise`.

If no render or redirect happens, `ActionController::Base` tries the implicit template `controller_path/action_name`; `ActionController::API` returns `204 No Content`.

## 04 — COMMON MISTAKES

The most frequent mistake is passing raw `params` to a model. Rails stops it before the model sees it.

```ruby run raises
require "action_controller"

params = ActionController::Parameters.new(article: { title: "T", admin: true })

# Mass assignment straight from params, with no permit/expect:
attrs = params[:article].to_h
```

`ActionController::UnfilteredParameters` is raised: the object was never permitted. The fix is `params.expect(article: [:title])` (Rails 8.0+) or `params.require(:article).permit(:title)` (all versions). The difference shows when input is malformed:

```ruby run
require "action_controller"

good  = ActionController::Parameters.new(person: { name: "Ada", role: "admin" })
wrong = ActionController::Parameters.new(person: "Ada")

p good.expect(person: [:name])
p good.require(:person).permit(:name)

begin
  wrong.expect(person: [:name])
rescue ActionController::ParameterMissing => e
  puts "expect  -> #{e.class}"
end

begin
  wrong.require(:person).permit(:name)
rescue NoMethodError => e
  puts "require -> #{e.class}"
end
```

With `expect`, a scalar where a hash is required becomes `ParameterMissing`, which Rails turns into a 400. The older `require(...).permit(...)` form hits `NoMethodError` here, which would be a 500.

> **WARNING** Never skip strong parameters by calling `params.permit!` or `to_unsafe_h` on user input. It turns off the only protection against clients setting attributes you did not intend, such as roles or ownership ids.

## 05 — PRODUCTION APPLICATION

Production controllers follow a short checklist. Authenticate and authorise in `before_action` filters declared in a base controller, with explicit `skip_before_action` for public endpoints, so a new controller is protected by default. Keep action bodies to a few lines and move multi-step work into models or plain objects. Set a response status deliberately: `201` with `Location` for create, `422` for validation failures, `404` through `rescue_from` for missing records.

Treat `params` as untrusted: use `expect`/`permit` on every write path, and validate ids belong to the current user by querying through an association (`current_user.articles.find(params[:id])`), not `Article.find`. Add `rescue_from` for domain errors in the base controller so every action responds consistently, and log, do not render, internal exception messages. Watch the order of filters: they run in declaration order, and an expensive callback placed before authentication runs for anonymous requests too.

If an endpoint serves only JSON, inheriting from `ActionController::API` avoids loading view and cookie machinery you do not use.

## Exercise

Create `PostsController < ActionController::API` with a `before_action :require_json` that responds `415` (via `head :unsupported_media_type`) unless `request.content_type` starts with `application/json`, and a `create` action using `params.expect(post: [:title])` that returns the title with `201`. Send three requests via `Rack::MockRequest`: one with `CONTENT_TYPE` `text/plain`, one with JSON and a valid body, and one with JSON but body `{}`.

### Hint

Pass JSON like `req.post("/posts", "CONTENT_TYPE" => "application/json", input: '{"post":{"title":"Hi"}}')`. Add `rescue_from ActionController::ParameterMissing` returning `400` so the last request does not raise out of the stack.

### Check

The three statuses print in order as `415`, `201`, `400`, and the `201` body contains `"title":"Hi"`.
