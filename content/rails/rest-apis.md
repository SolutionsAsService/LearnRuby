---
id: rest-apis
title: Building REST APIs
track: rails
module: 5
summary: Expose resources as JSON over HTTP with resourceful routes, ActionController::API, strong parameters and honest status codes.
related: [routing, controllers, validations, authentication, testing]
refs:
  - [Rails Guides: Using Rails for API-only Applications, https://guides.rubyonrails.org/api_app.html]
  - [Rails Guides: Rails Routing from the Outside In, https://guides.rubyonrails.org/routing.html]
  - [Rails Guides: Action Controller Overview, https://guides.rubyonrails.org/action_controller_overview.html]
  - [Rails API: ActionController::API, https://api.rubyonrails.org/classes/ActionController/API.html]
version: Rails 8.1 on Ruby 3.3. Everything below was run against the installed 8.1.4.1 gems.
---

## 01 — CONCEPT

A REST API treats your data as **resources** with stable URLs (`/posts`, `/posts/1`) and uses the HTTP verb to say what to do with them: `GET` reads, `POST` creates, `PATCH` updates, `DELETE` removes. The response carries two pieces of information: a **status code** that tells a machine whether it worked (`200`, `201`, `404`, `422`) and a **body**, usually JSON, that carries the data or the reason it did not.

Rails encodes this convention in `resources :posts`, which expands to the standard seven routes (`index`, `show`, `create`, ... ) mapped to conventionally named controller actions. For an API-only service you inherit from `ActionController::API` instead of `ActionController::Base`: it keeps routing, params, strong parameters, `render json:` and callbacks, and leaves out views, cookies and sessions, flash and the browser-oriented middleware.

The point is a contract. A mobile app, a JavaScript front end or another service will program against your status codes and JSON shapes, so they must be predictable and must not change by accident.

## 02 — IMPLEMENTATION

Rails needs a full application object to boot its middleware, but nothing stops us from defining one in a single file. Block 1 builds a tiny in-memory posts API and drives it through `Rack::MockRequest`, which sends real Rack requests with no network involved.

```ruby run
require "rails"
require "action_controller/railtie"
require "rack/mock_request"
require "json"

class ApiApp < Rails::Application
  config.eager_load = false
  config.secret_key_base = "x" * 64
  config.logger = Logger.new(nil)
  config.hosts.clear
  config.api_only = true
end

class PostsController < ActionController::API
  POSTS = { 1 => { id: 1, title: "Hello" } }

  def index = render(json: POSTS.values)

  def show
    post = POSTS[params[:id].to_i]
    return render(json: { error: "not found" }, status: :not_found) unless post
    render json: post
  end

  def create
    title = params.require(:post).permit(:title)[:title]
    if title.blank?
      return render(json: { errors: ["title can't be blank"] }, status: :unprocessable_entity)
    end
    id = POSTS.keys.max + 1
    POSTS[id] = { id:, title: }
    render json: POSTS[id], status: :created, location: "/posts/#{id}"
  end
end

ApiApp.initialize!
ApiApp.routes.draw { resources :posts, only: %i[index show create] }

puts ApiApp.routes.routes.map { |r|
  [r.verb, r.path.spec.to_s, "#{r.defaults[:controller]}##{r.defaults[:action]}"].join(" ")
}.grep(/posts#/)
puts ApiApp.middleware.map(&:name).grep(/Cookies|Session|Flash/).inspect
puts ActionController::API.ancestors.include?(ActionView::Layouts)

app = Rack::MockRequest.new(ApiApp)
json = { "CONTENT_TYPE" => "application/json" }
[
  app.get("/posts"),
  app.get("/posts/1"),
  app.get("/posts/9"),
  app.post("/posts", json.merge(input: { post: { title: "New" } }.to_json)),
  app.post("/posts", json.merge(input: { post: { title: "" } }.to_json))
].each { |res| puts "#{res.status} #{res.body}" }
```

1. `ActionController::API` is the base class; `render json:` calls `to_json` and sets `Content-Type: application/json`.
2. `render(json: {...}, status: :not_found)` pairs a body with a status symbol. Symbols such as `:created` (201) and `:unprocessable_entity` (422) map to the numeric codes.
3. `params.require(:post).permit(:title)` is strong parameters: only whitelisted keys leave the controller.
4. `ApiApp.initialize!` runs before `routes.draw`, because initialization loads `config/routes.rb` and would replace routes drawn earlier. In a generated app you never see this; the file `config/routes.rb` holds the `draw` block.
5. The `location:` option adds a `Location` header to the 201 response, the REST convention for "here is the new resource".

## 03 — INTERNAL MECHANICS

A request travels through the Rack middleware stack to the router, and the router instantiates your controller and calls the action. The last lines of block 1 asked the app for cookie, session or flash middleware and found none: an API-only stack is deliberately short, and `ActionController::API` does not include `ActionView::Layouts`.

The JSON request body is parsed into `params` by the Rails request object before your action runs, so `params[:post]` is a hash whether the data came from a form or JSON. `ActionDispatch::ShowExceptions` sits near the top: an exception raised in an action travels back up the stack and is turned into a response there, which is how `ActionController::ParameterMissing` becomes a `400` instead of a crash. `Rack::ConditionalGet` and `Rack::ETag` are part of the stack too and handle HTTP caching headers, which the last block uses.

## 04 — COMMON MISTAKES

**Mistake 1: letting a missing key crash.** `params.require(:post)` raises when the key is absent. Left alone, Rails answers with an empty `400`, not the JSON your clients expect.

```ruby run raises
require "action_controller"

params = ActionController::Parameters.new({})
params.require(:post)
```

Fix: translate the exception into your error format once, at the controller base, with `rescue_from`:

```ruby run
require "rails"
require "action_controller/railtie"
require "rack/mock_request"
require "json"

class ApiApp < Rails::Application
  config.eager_load = false
  config.secret_key_base = "x" * 64
  config.logger = Logger.new(nil)
  config.hosts.clear
  config.api_only = true
end

class ApplicationController < ActionController::API
  rescue_from ActionController::ParameterMissing do |e|
    render json: { error: "missing parameter", param: e.param }, status: :bad_request
  end
end

class PostsController < ApplicationController
  def create
    title = params.require(:post).permit(:title)[:title]
    render json: { title: }, status: :created
  end
end

ApiApp.initialize!
ApiApp.routes.draw { resources :posts, only: :create }

app = Rack::MockRequest.new(ApiApp)
res = app.post("/posts", "CONTENT_TYPE" => "application/json", input: "{}")
puts "#{res.status} #{res.body}"
res = app.post("/posts", "CONTENT_TYPE" => "application/json", input: { post: { title: "ok" } }.to_json)
puts "#{res.status} #{res.body}"
```

**Mistake 2: rendering twice.** `render` does not stop the action. A guard clause without `return` renders a second time and Rails refuses.

```ruby run raises
require "action_controller"

class PostsController < ActionController::API
  def show
    render json: { error: "not found" }, status: :not_found if params[:id] == "9"
    render json: { id: params[:id] }
  end
end

env = Rack::MockRequest.env_for("/posts/9?id=9")
PostsController.action(:show).call(env)
```

Fix: write `return render(...)` or `render(...) and return`, as the `show` action in block 1 does.

> **WARNING** Do not answer errors with `200 OK` and an `{"error": ...}` body. Clients, proxies and monitoring read the status line first; a failure hidden behind `200` is invisible to all of them.

## 05 — PRODUCTION APPLICATION

Real APIs add a few habits on top of the pattern above.

- **One error shape.** Put `rescue_from` for `ActiveRecord::RecordNotFound` (404), `ParameterMissing` (400) and validation failures (422) in a base controller, so every endpoint answers the same way.
- **Conditional GET.** `stale?(etag: record)` returns `304 Not Modified` when the client already has the current version, saving the body. The last block shows it.
- **Authentication and rate limits** belong in front of every controller; see the `authentication` lesson.
- **Version in the URL or a header** before you have a second client, not after. Changing a JSON field's type breaks callers silently.
- **Pagination.** Never return an unbounded `index`. Cap page size on the server.
- **CORS.** Browsers calling your API from another origin need CORS headers, which come from middleware (the `rack-cors` gem is the common choice; it is not installed here, so it is not shown running).

```ruby run
require "rails"
require "action_controller/railtie"
require "rack/mock_request"

class ApiApp < Rails::Application
  config.eager_load = false
  config.secret_key_base = "x" * 64
  config.logger = Logger.new(nil)
  config.hosts.clear
  config.api_only = true
end

class PostsController < ActionController::API
  POST = { id: 1, title: "Hello", version: 3 }

  def show
    render json: POST if stale?(etag: POST)
  end
end

ApiApp.initialize!
ApiApp.routes.draw { resources :posts, only: :show }

app = Rack::MockRequest.new(ApiApp)
first = app.get("/posts/1")
puts first.status
again = app.get("/posts/1", "HTTP_IF_NONE_MATCH" => first.headers["etag"])
puts again.status
puts again.body.inspect
```

The second request sends the `ETag` back in `If-None-Match`; because the resource is unchanged, `stale?` renders nothing and Rails answers `304` with an empty body.

## Exercise

Extend the posts API from block 1 with `PATCH /posts/:id` and `DELETE /posts/:id`. `PATCH` takes `{ "post": { "title": "..." } }` and returns the updated post with `200`, or `422` for a blank title. `DELETE` returns `204` with no body (`head :no_content`), and a missing id returns `404` for both verbs. Add the two actions to the controller and the verbs to `only:` in the routes.

### Hint

Look the post up in a private method that returns `nil` when missing, and use `head :no_content` for the delete. Remember `PATCH` is sent with `app.patch(path, ...)` on `Rack::MockRequest`.

### Check

Requests in order: `PATCH /posts/1` with title "Edited" gives `200 {"id":1,"title":"Edited"}`, `PATCH /posts/1` with an empty title gives `422`, `DELETE /posts/1` gives `204`, and `DELETE /posts/1` again gives `404`.
