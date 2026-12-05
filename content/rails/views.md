---
id: views
title: Views and templates
track: rails
module: 5
summary: ERB templates, layouts, partials and helpers, automatic HTML escaping, and the ActionView rendering pipeline run outside a full app.
related: [controllers, mvc-architecture, routing]
refs:
  - [Rails Guides: Action View Overview, https://guides.rubyonrails.org/action_view_overview.html]
  - [Rails Guides: Layouts and Rendering in Rails, https://guides.rubyonrails.org/layouts_and_rendering.html]
  - [Rails API: ActionView::Helpers, https://api.rubyonrails.org/classes/ActionView/Helpers.html]
  - [Rails API: ActionView::Helpers::FormHelper, https://api.rubyonrails.org/classes/ActionView/Helpers/FormHelper.html]
version: Ruby 3.3 ; Rails 8.1
---

## 01 — CONCEPT

A view turns data the controller prepared into a response body. In Rails that is mostly ERB, a template language that embeds Ruby in text: `<%= expression %>` inserts a value, `<% code %>` runs code without output. Templates live in `app/views/<controller>/<action>.html.erb`, the same path the controller would pick implicitly.

Three structures keep templates small. A **layout** wraps every page (`app/views/layouts/application.html.erb`) and marks the spot for the page with `yield`. A **partial** is a reusable fragment whose file name starts with an underscore (`_post.html.erb`) and is rendered with `render`. A **helper** is a Ruby method available inside templates, either built in (`link_to`, `number_to_currency`, `form_with`) or your own in `app/helpers`.

The security idea matters most: output is **escaped by default**. `<%= user_input %>` turns `<` into `&lt;`, so a name like `<script>` shows as text instead of executing. You opt out only by marking a string as `html_safe`, which asserts you vouch for it.

## 02 — IMPLEMENTATION

First, the rendering engine alone. `ActionView::Base` renders a template string with locals and the standard helpers, no controller required.

```ruby run
require "action_view"

Post = Struct.new(:title, :body)
posts = [Post.new("Hello <b>world</b>", "First"), Post.new("Q&A", "Second")]

template = <<~ERB
  <h1><%= heading %></h1>
  <ul>
  <% posts.each do |post| %>
    <li><%= post.title %></li>
  <% end %>
  </ul>
  <p><%= raw "<i>raw html</i>" %></p>
  <p><%= content_tag :span, "x & y", class: %w[badge big] %></p>
  <p><%= link_to "Home", "/" %></p>
  <p><%= number_to_currency(1234.5) %> | <%= pluralize(posts.size, "post") %> | <%= truncate("hello wonderful world", length: 12) %></p>
ERB

view = ActionView::Base.with_empty_template_cache.with_view_paths([])
puts view.render(inline: template, locals: { heading: "Posts", posts: posts })
```

1. `<%= heading %>` prints a local variable. Locals are passed per render; they are not instance variables.
2. `posts.each do |post| ... end` is written with `<% %>` (no equals sign) because the loop itself prints nothing, only the `<li>` inside does.
3. `post.title` contains `<b>`; the output shows `&lt;b&gt;` because the default is escaping. `Q&A` becomes `Q&amp;A`.
4. `raw` (and `html_safe`) skip escaping. The `<i>` survives because *you* declared it safe.
5. `content_tag` and `link_to` build tags, escape their content and attributes, and join array classes with a space.
6. `number_to_currency`, `pluralize`, and `truncate` are text helpers from `ActionView::Helpers`.

Next, the controller path. This example puts real template files in a temporary directory, adds a layout, a partial rendered for a collection, and a helper exposed from the controller. `prepend_view_path` is how Rails apps find `app/views`.

```ruby run
require "action_controller"
require "rack/mock_request"
require "tmpdir"
require "fileutils"

Dir.mktmpdir do |dir|
  FileUtils.mkdir_p("#{dir}/posts")
  FileUtils.mkdir_p("#{dir}/layouts")
  File.write("#{dir}/layouts/application.html.erb", "<main>\n<%= yield %>\n</main>\n")
  File.write("#{dir}/posts/index.html.erb", <<~ERB)
    <h1><%= @heading %></h1>
    <%= render partial: "post", collection: @posts %>
    <p><%= shout("done") %></p>
  ERB
  File.write("#{dir}/posts/_post.html.erb", "<li><%= post[:title] %></li>\n")

  class PostsController < ActionController::Base
    layout "application"
    helper_method :shout

    def index
      @heading = "All <posts>"
      @posts = [{ title: "A & B" }, { title: "C" }]
    end

    private

    def shout(text) = "#{text.upcase}!"
  end
  PostsController.prepend_view_path(dir)

  routes = ActionDispatch::Routing::RouteSet.new
  routes.draw { resources :posts, only: :index }

  response = Rack::MockRequest.new(routes).get("/posts")
  puts response.status
  puts response.headers["content-type"]
  puts response.body
end
```

`@heading` and `@posts` set in the action are visible in the template. `render partial: "post", collection: @posts` renders `_post.html.erb` once per item, exposing each as the local `post`. `helper_method :shout` makes a controller method callable from views. The layout wraps the result at `yield`.

In a generated app, `form_with` and `<%= render @posts %>` are the daily tools. They need a request and routes (CSRF token, URL generation), so this one is shown but not run:

```erb
<%= form_with model: @post do |form| %>
  <% if @post.errors.any? %>
    <ul>
      <% @post.errors.full_messages.each do |message| %>
        <li><%= message %></li>
      <% end %>
    </ul>
  <% end %>
  <%= form.label :title %>
  <%= form.text_field :title %>
  <%= form.submit %>
<% end %>

<%= render @posts %>
```

## 03 — INTERNAL MECHANICS

Rendering is a pipeline. The controller asks `ActionView::Renderer` to find a template by name, formats (`html`), variants, and handlers (`erb`, `builder`, `jbuilder`) across the view paths. A found `ActionView::Template` is **compiled once** into a Ruby method on a per-class module, and later requests call that method. The ERB handler (Erubi) turns the template into Ruby that appends literal text and `<%= %>` values to an output buffer; values are escaped on the way in unless they are an `ActiveSupport::SafeBuffer`.

`html_safe` does not clean anything; it returns a `SafeBuffer`, a String subclass flagged as trusted. Concatenating an unsafe string into a `SafeBuffer` escapes it, which is why helpers like `safe_join` and `content_tag` compose correctly.

The view object is an instance of `ActionView::Base`. The controller copies its instance variables onto it (`view_assigns`) and includes helper modules, which explains why `@posts` appears in the template and why helpers can use `params` or `request` through delegation. The layout is rendered after the template, and the template's output becomes what `yield` returns.

## 04 — COMMON MISTAKES

Most view failures are `nil` surprises: a template assumes an object the controller did not set. The error is wrapped in `ActionView::Template::Error`, which shows template lines in a real app.

```ruby run raises
require "action_view"

view = ActionView::Base.with_empty_template_cache.with_view_paths([])

begin
  view.render(inline: "<p><%= user.name %></p>", locals: { user: nil })
rescue ActionView::Template::Error => e
  # The backtrace holds generated method names, so print only the message.
  warn "#{e.class}: #{e.message.lines.first.strip}"
  exit 1
end
```

The fix is in the controller or model (make sure `user` exists, or redirect), or in the template with a guard such as `user&.name`. Do not scatter `try` calls to hide missing data.

The second mistake is `html_safe` on user input, which turns escaping off for it:

```ruby run
require "action_view"

view = ActionView::Base.with_empty_template_cache.with_view_paths([])
comment = "<script>alert(1)</script>"

puts view.render(inline: "<%= comment %>", locals: { comment: comment })
puts view.render(inline: "<%= comment.html_safe %>", locals: { comment: comment })
puts view.render(inline: "<%= sanitize(comment) %>", locals: { comment: comment }).inspect
```

> **WARNING** Calling `html_safe` or `raw` on anything a user can influence is a cross-site scripting hole. If you must allow some HTML, use `sanitize`, which keeps an allowlist of tags and attributes.

## 05 — PRODUCTION APPLICATION

In production, templates are compiled once and cached, so rendering cost is dominated by what you do inside them: queries triggered from a template (an N+1 in `post.author.name`) and rendering thousands of partials. Load data in the controller with `includes`, render collections with `render partial:, collection:` (one lookup, many renders) rather than a loop calling `render`, and use fragment caching (`cache post do ... end`) for expensive parts.

Keep logic out of templates. A template that needs more than a conditional or a loop wants a helper, a presenter object, or a model method. Choose names for partials and helpers that mirror domain concepts (`_post`, `post_status_badge`) so they can be reused across pages. Check the layout for `csrf_meta_tags` and `csp_meta_tag` and keep them. Remember that escaping depends on the output context: Rails escapes HTML text and attribute values, but you must still be careful with URLs from users (`link_to "x", user_supplied` can carry `javascript:` URLs) and with data embedded in `<script>` blocks, where you should serialise with `to_json` rather than interpolating.

Finally, test views through request or system tests that assert on the rendered page, since a template error appears only when it renders.

## Exercise

Render a small invoice with `ActionView::Base`: locals `customer` (a string containing `<` or `&`) and `items` (an array of structs with `name` and `cents`). The template prints each item with `number_to_currency(item.cents / 100.0)`, a line with the total, and `pluralize(items.size, "item")`. Show that the customer name is escaped.

### Hint

Build `view = ActionView::Base.with_empty_template_cache.with_view_paths([])` and call `view.render(inline: template, locals: {...})`. Compute the total in Ruby with `items.sum(&:cents)` inside the template or pass it as a local.

### Check

The output shows `&lt;`/`&amp;` in place of the characters in the customer name, each price formatted like `$12.50`, the total correct, and a line ending in `3 items` (for three items).
