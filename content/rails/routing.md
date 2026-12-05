---
id: routing
title: Routing
track: rails
module: 5
summary: How `config/routes.rb` maps verbs and paths to controller actions, generates URL helpers, and what the router does when nothing matches.
related: [mvc-architecture, controllers, rest-apis]
refs:
  - [Rails Guides: Rails Routing from the Outside In, https://guides.rubyonrails.org/routing.html]
  - [Rails API: ActionDispatch::Routing::Mapper::Resources, https://api.rubyonrails.org/classes/ActionDispatch/Routing/Mapper/Resources.html]
  - [Rails API: ActionDispatch::Routing::RouteSet, https://api.rubyonrails.org/classes/ActionDispatch/Routing/RouteSet.html]
version: Ruby 3.3 ; Rails 8.1
---

## 01 — CONCEPT

The router is the first piece of your own code a request meets. It answers two questions. Given an HTTP verb and a path, which controller action should run, and with which parameters pulled from the path? And in the other direction: given a controller action and some values, what URL should a link point to? One declaration in `config/routes.rb` serves both directions, so a URL is defined in a single place and never typed as a string again.

The design leans on REST. `resources :posts` declares seven conventional routes (index, show, new, create, edit, update, destroy) and gives each a name that produces helpers like `posts_path` and `post_path(post)`. You can add custom routes, but the pull of the convention is strong: if you can model a feature as a resource with a nested or extra resource, controllers stay small.

In a real app the file is `config/routes.rb` with `Rails.application.routes.draw do ... end`. The same DSL runs on a standalone `ActionDispatch::Routing::RouteSet`, which lets us execute everything in this lesson without generating an application. The route set needs controller classes to exist only when it dispatches or recognises, so we define empty stubs.

## 02 — IMPLEMENTATION

```ruby run
require "action_controller"

module Admin; end
%w[Posts Comments Pages Sessions].each do |n|
  Object.const_set("#{n}Controller", Class.new(ActionController::Base))
end
Admin.const_set(:PostsController, Class.new(ActionController::Base))

routes = ActionDispatch::Routing::RouteSet.new
routes.draw do
  root "posts#index"
  resources :posts do
    member { post :publish }
    collection { get :archived }
    resources :comments, only: %i[index create], shallow: true
  end
  namespace :admin do
    resources :posts, only: :index
  end
  get "p/:slug", to: "pages#show", constraints: { slug: /[a-z-]+/ }, as: :page
  resource :session, only: %i[new create destroy]
end

routes.routes.each do |r|
  path = r.path.spec.to_s.sub("(.:format)", "")
  puts "#{r.verb.ljust(6)} #{path.ljust(26)} #{r.defaults.values_at(:controller, :action).join('#')}"
end
```

1. `root "posts#index"` maps `GET /` to `PostsController#index`; the string is `controller#action`.
2. `resources :posts do ... end` expands to the seven REST routes. `member { post :publish }` adds a route that needs an `:id` (`/posts/:id/publish`); `collection { get :archived }` adds one that does not (`/posts/archived`).
3. `resources :comments, only: %i[index create], shallow: true` nests comments under a post for the actions that need the parent. The route table shows `post_id` for them.
4. `namespace :admin` prefixes the path with `/admin` and the controller with `Admin::`, so the target is `admin/posts#index`.
5. `constraints: { slug: /[a-z-]+/ }` restricts what the dynamic segment may match, and `as: :page` names the helper.
6. `resource :session` is the **singular** form: no `:id` in the path, but the controller is still plural (`SessionsController`).

The output shows the order the router consults, and order matters: `/posts/archived` is listed before `/posts/:id`, so `archived` is not mistaken for an id. Now ask the two questions in code.

```ruby run
require "action_controller"

%w[Posts Pages].each { |n| Object.const_set("#{n}Controller", Class.new(ActionController::Base)) }

routes = ActionDispatch::Routing::RouteSet.new
routes.draw do
  resources :posts do
    member { post :publish }
  end
  get "p/:slug", to: "pages#show", constraints: { slug: /[a-z-]+/ }, as: :page
end

# Path -> action
p routes.recognize_path("/posts/3/publish", method: :post)
p routes.recognize_path("/p/hello-world")

# Action -> path
helpers = routes.url_helpers
puts helpers.publish_post_path(2)
puts helpers.page_path(slug: "x-y")
puts helpers.posts_path(page: 2, q: "a b")
puts helpers.post_url(1, host: "example.com", anchor: "c")

# A path the constraint rejects
begin
  routes.recognize_path("/p/Hello_1")
rescue ActionController::RoutingError => e
  puts "#{e.class}: #{e.message}"
end
```

Extra keyword arguments that are not path segments (`page: 2, q: "a b"`) become the query string. `_path` helpers return a path; `_url` helpers need a host and return an absolute URL.

## 03 — INTERNAL MECHANICS

The `draw` block runs once at boot (and again on reload in development). Each DSL call builds a `Journey::Route` holding a verb, a path pattern, and defaults such as `controller` and `action`. The `RouteSet` compiles all of them into a table, and each named route also defines a URL helper method on the module returned by `url_helpers`.

On a request, the router walks candidate routes in definition order and the first whose verb, path pattern, and constraints all match wins. Path segments like `:id` become entries in `params`, merged with the route defaults. A route's constraints are tested at match time, so a failing constraint behaves exactly like an absent route and the search continues. If no route matches, the router raises `ActionController::RoutingError`; in a real app the exceptions middleware turns that into a 404.

Generation works from the same table: `publish_post_path(2)` finds the named route, substitutes `2` for `:id`, and appends unused options as a query string. If a required segment is missing, generation cannot proceed and raises `ActionController::UrlGenerationError`.

## 04 — COMMON MISTAKES

Because helpers are generated from route definitions, a helper call that omits a required segment fails loudly rather than producing a broken link. This usually happens when `post_path` is called with `nil` because the record was not found or not assigned.

```ruby run raises
require "action_controller"

PostsController = Class.new(ActionController::Base)
routes = ActionDispatch::Routing::RouteSet.new
routes.draw { resources :posts, only: :show }

post = nil
routes.url_helpers.post_path(post)
```

The error message lists the missing required keys. Fix the caller so a real record (or id) reaches the helper; do not rescue the error to hide it.

A second mistake is order: a greedy dynamic route defined before a literal one swallows it.

```ruby run
require "action_controller"

%w[Posts Pages].each { |n| Object.const_set("#{n}Controller", Class.new(ActionController::Base)) }

greedy_first = ActionDispatch::Routing::RouteSet.new
greedy_first.draw do
  get "docs/:name", to: "pages#show"
  get "docs/new", to: "posts#new"
end

literal_first = ActionDispatch::Routing::RouteSet.new
literal_first.draw do
  get "docs/new", to: "posts#new"
  get "docs/:name", to: "pages#show"
end

p greedy_first.recognize_path("/docs/new")
p literal_first.recognize_path("/docs/new")
```

> **WARNING** Declaring a GET route for an action that changes data (`get "posts/:id/delete"`) makes it triggerable by prefetching, crawlers, and cross-site `<img>` tags. Use `delete`, `post`, or `patch`.

## 05 — PRODUCTION APPLICATION

Run `bin/rails routes` (add `-g posts` to filter, `-c PostsController` for one controller) in a real app; it prints the same table you built here, which is the fastest way to answer "why does this URL 404?". Keep routes resourceful, and limit them with `only:` so you do not expose actions the controller does not implement. Deep nesting produces long, brittle helpers: nest one level and use `shallow: true` for the rest.

Use `namespace` for code organisation that also changes the URL (`/admin`), `scope` for path-only changes, and `constraints` for things like subdomains or format. A constraint written as a lambda runs on every candidate request, so keep it cheap and side-effect free. Changing a route path breaks bookmarks and external callers: keep the old one with `redirect("/new")` for as long as clients need it. Because helpers raise on missing keys, treat a `UrlGenerationError` in production logs as a data bug (a record without the attribute the route needs), not as a routing bug.

Finally, routes are public API. Mounted engines, health checks (`get "up"` in a default Rails 8 app), and webhooks all live in the same file, so review route changes like code that handles untrusted input.

## Exercise

Write a route set for a blog with: root to `articles#index`; `resources :articles` with a `member` route `POST /articles/:id/feature`; and a `GET /tags/:name` route served by `tags#show` where `name` may only contain lowercase letters. Define stub controllers for `Articles` and `Tags`. Print the table in the format `VERB PATH controller#action`, recognise `/tags/ruby`, and show the error for `/tags/Ruby`.

### Hint

Reuse the pattern from section 02: `Object.const_set` to create stub controllers, `routes.routes.each` for the table, and `rescue ActionController::RoutingError` for the failing path. The constraint is `{ name: /[a-z]+/ }`.

### Check

The table contains `POST /articles/:id/feature articles#feature` and `GET /tags/:name tags#show`; `recognize_path("/tags/ruby")` returns `{:controller=>"tags", :action=>"show", :name=>"ruby"}`; and `/tags/Ruby` prints `ActionController::RoutingError`.
