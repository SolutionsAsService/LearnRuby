---
id: mvc-architecture
title: MVC and the Rails request path
track: rails
module: 5
summary: How one HTTP request travels from Rack through the router and controller to the model and view, shown with a tiny Rack app that records each hop.
related: [routing, controllers, active-record, views]
refs:
  - [Rails Guides: Getting Started with Rails, https://guides.rubyonrails.org/getting_started.html]
  - [Rails Guides: Rails on Rack, https://guides.rubyonrails.org/rails_on_rack.html]
  - [Rails API: ActionController::Metal, https://api.rubyonrails.org/classes/ActionController/Metal.html]
version: Ruby 3.3 ; Rails 8.1
---

## 01 — CONCEPT

Model-View-Controller splits a web application by responsibility. The **model** owns data and the rules about it (in Rails, usually an Active Record class backed by a table). The **view** turns data into a response body (ERB, JSON builders). The **controller** receives a request, asks models for what it needs, and chooses a response. Nothing in the pattern is specific to Rails, but Rails fixes the names and locations: `app/models`, `app/views`, `app/controllers`, so a new teammate can find any behaviour by following the URL.

The reason for the split is change. HTML gets redesigned weekly, business rules monthly, and the URL scheme rarely. If SQL lives in templates, every redesign risks the data layer. If validation lives in controllers, a console script or a background job skips it. Keeping each concern in one place means each can be tested, replaced, or reused on its own.

Underneath MVC is **Rack**, the Ruby interface every Ruby web server speaks: an application is any object with `call(env)` returning `[status, headers, body]`. Rails is a stack of Rack applications. `Rails.application` is one, the router is one, and a controller action is exposed to the router as one. The full path is: server, middleware, router, controller, model, view, and back out through the same middleware.

## 02 — IMPLEMENTATION

The script below builds that path by hand with the real Rails parts but no generated app: a one-table model, a controller, a route set, and a Rack middleware that records every hop into `TRACE`. The route carries a `constraints` lambda so we can see the router matching before the controller starts.

```ruby run
require "active_record"
require "action_controller"
require "rack/mock_request"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Migration.verbose = false
ActiveRecord::Schema.define { create_table(:notes) { |t| t.string :title, null: false } }

TRACE = []

class Note < ActiveRecord::Base
  validates :title, presence: true
  after_find { TRACE << "model: Note loaded from the database" }
end

class NotesController < ActionController::Base
  def show
    TRACE << "controller: NotesController#show"
    @note = Note.find(params[:id])
    render inline: "<h1><%= @note.title %></h1>", type: :erb
    TRACE << "view: ERB rendered"
  end
end

class Timing
  def initialize(app) = @app = app

  def call(env)
    TRACE << "rack: middleware in  #{env['REQUEST_METHOD']} #{env['PATH_INFO']}"
    status, headers, body = @app.call(env)
    TRACE << "rack: middleware out #{status}"
    [status, headers, body]
  end
end

routes = ActionDispatch::Routing::RouteSet.new
routes.draw do
  get "/notes/:id", to: "notes#show",
      constraints: ->(req) { TRACE << "router: matched #{req.path}"; true }
end

Note.create!(title: "Hello MVC")
TRACE.clear

response = Rack::MockRequest.new(Timing.new(routes)).get("/notes/1")
puts response.status
puts response.body
puts TRACE
```

1. `ActiveRecord::Schema.define { create_table(:notes) ... }` creates the table the model maps to; `class Note < ActiveRecord::Base` needs no column declarations, Active Record reads them from the database.
2. `after_find { TRACE << ... }` is a model callback; it fires when `Note.find` instantiates a row, which proves the controller reached the model.
3. In `NotesController#show`, `params[:id]` comes from the path segment the router captured. `Note.find` asks the model; `render inline:` hands the instance variable `@note` to the view layer.
4. `Timing` is plain Rack: it wraps `@app.call(env)`, so it sees the request on the way in and the status on the way out.
5. `Timing.new(routes)` shows that the `RouteSet` is itself a Rack app; real Rails puts a whole stack of middleware in front of it.

## 03 — INTERNAL MECHANICS

Rails boots by building a middleware stack (`bin/rails middleware` prints yours) whose innermost app is the route set. The Journey router compiles your routes into a matching table. When a request arrives, it finds the first route whose verb and path match, then calls the route's endpoint. For `"notes#show"` the endpoint is a dispatcher that looks up `NotesController` and asks it to dispatch the `show` action for this request.

That dispatch creates a new controller instance **per request**. This is why instance variables such as `@note` are request-local and why a controller is never shared between threads. `ActionController::Metal` processes the action through callbacks, runs your method, and if you did not render explicitly it tries the implicit template `notes/show`. The controller then produces `[status, headers, body]`, which travels back through the middleware you saw in the trace.

The view is not a separate server. It is a rendering context, an `ActionView::Base` subclass whose instance receives the controller's instance variables, which explains the common feel that views "see" `@note`. Models know nothing about any of it: `Note` never mentions requests, so the same class works from `rails console`, a job, or a test.

## 04 — COMMON MISTAKES

The classic mistake is bypassing the layering: rendering decisions inside a model, or querying inside a template. A more mechanical error is a route that points at a controller that does not exist. The router matches the path first, and the failure appears only when the request is dispatched.

```ruby run raises
require "action_controller"
require "rack/mock_request"

routes = ActionDispatch::Routing::RouteSet.new
routes.draw { get "/ghost", to: "ghosts#show" }

# GhostsController was never defined: the path matches, dispatch fails.
Rack::MockRequest.new(routes).get("/ghost")
```

In a real app in development, this surfaces as the "uninitialized constant GhostsController" error page. The fix is to define the controller (or fix the typo in the route). Notice what the error is not: it is not a 404, because routing succeeded.

> **WARNING** Do not put request objects (`params`, `session`, `current_user`) into a model method signature to "make it convenient". A model that needs the request cannot be used from a job or console. Pass plain values from the controller instead.

## 05 — PRODUCTION APPLICATION

In production the same path exists with more layers: a reverse proxy, Rack middleware for host authorization, SSL, cookies and sessions, parameter parsing, and exception handling. Most performance questions are answered by asking which hop is slow. The log line Rails writes per request already splits time into controller, view, and Active Record portions, which tells you where to look first.

Keep controllers thin: parse parameters, call a model or a plain Ruby object, pick a response. Put reusable rules in models (or service objects the model layer owns), and keep views free of queries. When a request misbehaves, reproduce it through `Rack::MockRequest` or an integration test rather than only through the browser: it exercises the whole path, as the script above does. For anything that runs in more than one process (jobs, rake tasks), assume the controller and view do not exist, and your model code must stand alone.

## Exercise

Extend the Rack app from section 02 with a second middleware, `Counter`, placed *outside* `Timing`, that appends `"counter: request #N"` to `TRACE` where N increments per request. Send two requests for `/notes/1`. Then add a second note and request `/notes/2` once.

### Hint

Wrap like `Counter.new(Timing.new(routes))`. Keep the count in an instance variable of the `Counter` object set in `initialize`, and create the `Rack::MockRequest` once so it reuses the same stack.

### Check

The trace for the three requests shows `counter: request 1`, `2`, `3` in order, each followed by the router, controller, model, and view lines, and every response status is `200`.
