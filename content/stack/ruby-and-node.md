---
id: ruby-and-node
title: Ruby and Node together
track: stack
module: 8
summary: A Rails-style JSON API consumed by a TypeScript Next.js frontend: an OpenAPI contract, CORS, bearer tokens, Docker Compose, and an honest look at when to keep Node.
related: [rest-apis, authentication, deployment, service-boundaries, ruby-tooling]
refs:
  - [Ruby on Rails Guides: API-only applications, https://guides.rubyonrails.org/api_app.html]
  - [Ruby on Rails Guides: Rails on Rack, https://guides.rubyonrails.org/rails_on_rack.html]
  - [Ruby on Rails Guides: Securing Rails Applications, https://guides.rubyonrails.org/security.html]
  - [Ruby docs: Net::HTTP, https://docs.ruby-lang.org/en/3.3/Net/HTTP.html]
  - [Ruby docs: Psych (YAML), https://docs.ruby-lang.org/en/3.3/Psych.html]
  - [Ruby docs: TCPServer, https://docs.ruby-lang.org/en/3.3/TCPServer.html]
  - [Bundler: bundle config, https://bundler.io/man/bundle-config.1.html]
version: Ruby 3.3, Rails 8.1, Node 22. Rack 3 (lowercase header names).
---

## 01 — CONCEPT

Ruby and Node meet in more places than "which is faster". The common, healthy split is: **Rails owns data, rules and the JSON API; a TypeScript app (often Next.js) owns the browser experience.** They agree on a *contract*, usually an OpenAPI document, and talk over HTTP. Neither imports the other's code.

Where each tends to fit:

- **Ruby/Rails**: domain logic, ActiveRecord over PostgreSQL, background jobs, admin tools, mature conventions for auth, migrations and mail. Fast to build and read for CRUD-heavy products.
- **Node/TypeScript**: anything running in the browser (there is no other choice), server-side rendering of React, edge and serverless functions, build tooling (Rails apps that bundle JavaScript, for example with jsbundling-rails, run Node-based tools; Rails 8 defaults to importmap and needs no Node), real-time websocket gateways with a large ecosystem.

Keep Node where the browser or its ecosystem demands it. Keep Ruby where the business rules and data live. Rewriting a working Rails core into Node, or the reverse, to unify languages rarely pays for itself; the contract between them is the part to invest in. A single full-stack Rails app with Hotwire is also a legitimate answer when you do not need a separate frontend, so a split is a decision with a cost: two deploys, two dependency sets, one more network boundary.

Everything the frontend sees is an HTTP request, so the first thing to see is a Rack JSON endpoint. Rails controllers are built on Rack, so this is the same machinery without the framework.

```ruby run
require "rack"
require "json"

app = lambda do |env|
  req = Rack::Request.new(env)
  if req.get? && req.path_info == "/api/products"
    body = JSON.generate(products: [{ id: 1, name: "Keyboard", price_cents: 4900 }])
    [200, { "content-type" => "application/json" }, [body]]
  else
    [404, { "content-type" => "application/json" }, [JSON.generate(error: "not_found")]]
  end
end

res = Rack::MockRequest.new(app).get("/api/products")
puts res.status
puts res.headers["content-type"]
puts JSON.parse(res.body).inspect
puts Rack::MockRequest.new(app).get("/nope").status
```

## 02 — IMPLEMENTATION

The API below has three layers, outermost first: CORS (so browsers can call it), bearer-token authentication, then the endpoints. A Rails API would use `rack-cors` (a gem, not installed here) and a `before_action`, but the behaviour is identical and it runs here.

```ruby run
require "rack"
require "json"

class Cors
  ALLOWED = ["http://localhost:3000"].freeze
  def initialize(app) = @app = app

  def call(env)
    origin = env["HTTP_ORIGIN"]
    allowed = ALLOWED.include?(origin)
    if env["REQUEST_METHOD"] == "OPTIONS" && env["HTTP_ACCESS_CONTROL_REQUEST_METHOD"]
      return [204, allowed ? headers(origin).merge("access-control-allow-methods" => "GET, POST",
                                                  "access-control-allow-headers" => "authorization, content-type") : {}, []]
    end
    status, hdrs, body = @app.call(env)
    hdrs = hdrs.merge(headers(origin)) if allowed
    [status, hdrs, body]
  end

  def headers(origin) = { "access-control-allow-origin" => origin, "vary" => "origin" }
end

class BearerAuth
  TOKEN = "dev-token-123"
  def initialize(app) = @app = app

  def call(env)
    given = env["HTTP_AUTHORIZATION"].to_s.delete_prefix("Bearer ")
    return [401, { "content-type" => "application/json" }, ['{"error":"unauthorized"}']] unless Rack::Utils.secure_compare(given, TOKEN)
    @app.call(env)
  end
end

class Api
  PRODUCTS = [{ id: 1, name: "Keyboard", price_cents: 4900 }, { id: 2, name: "Mouse", price_cents: 2500 }].freeze

  def call(env)
    req = Rack::Request.new(env)
    case [req.request_method, req.path_info]
    in ["GET", "/api/products"] then json(200, products: PRODUCTS)
    in ["GET", %r{\A/api/products/(\d+)\z}]
      found = PRODUCTS.find { |p| p[:id] == $1.to_i }
      found ? json(200, found) : json(404, error: "not_found")
    else json(404, error: "not_found")
    end
  end

  def json(status, payload) = [status, { "content-type" => "application/json" }, [JSON.generate(payload)]]
end

APP = Cors.new(BearerAuth.new(Api.new))
mock = Rack::MockRequest.new(APP)
origin = { "HTTP_ORIGIN" => "http://localhost:3000" }
auth = { "HTTP_AUTHORIZATION" => "Bearer dev-token-123" }

r = mock.get("/api/products", origin)
puts "no token: #{r.status} #{r.body}"
r = mock.get("/api/products/2", origin.merge(auth))
puts "with token: #{r.status} #{r.body}"
puts "CORS header: #{r.headers['access-control-allow-origin']}"
r = mock.get("/api/products/9", origin.merge(auth))
puts "missing: #{r.status} #{r.body}"
r = mock.options("/api/products", origin.merge("HTTP_ACCESS_CONTROL_REQUEST_METHOD" => "GET"))
puts "preflight: #{r.status} #{r.headers['access-control-allow-methods']} | #{r.headers['access-control-allow-headers']}"
r = mock.options("/api/products", "HTTP_ORIGIN" => "https://evil.example", "HTTP_ACCESS_CONTROL_REQUEST_METHOD" => "GET")
puts "preflight from stranger: #{r.status} allow-origin=#{r.headers['access-control-allow-origin'].inspect}"
```

1. `Cors#call` answers a preflight (`OPTIONS` plus `Access-Control-Request-Method`) itself, *before* authentication, because browsers never send credentials on a preflight.
2. For real requests it adds `access-control-allow-origin` only for origins on the list; `vary: origin` stops caches from reusing one origin's answer for another.
3. `BearerAuth` strips `Bearer ` and compares in constant time with `Rack::Utils.secure_compare`.
4. `Api#call` pattern-matches `[method, path]`; `$1` is the first capture of the regexp that just matched.
5. The stranger's preflight returns 204 with no allow headers, so the browser blocks the call. The server was never "hacked": CORS is a browser policy, not authentication.

**The contract.** The frontend and API agree on an OpenAPI document. It lives in the API repo, and the frontend generates types from it. A fragment:

```yaml
openapi: 3.1.0
info: { title: Shop API, version: "1.0" }
paths:
  /api/products:
    get:
      security: [{ bearerAuth: [] }]
      responses:
        "200":
          content:
            application/json:
              schema:
                type: object
                required: [products]
                properties:
                  products:
                    type: array
                    items: { $ref: "#/components/schemas/Product" }
components:
  securitySchemes:
    bearerAuth: { type: http, scheme: bearer }
  schemas:
    Product:
      type: object
      required: [id, name, price_cents]
      properties:
        id: { type: integer }
        name: { type: string }
        price_cents: { type: integer }
```

On the TypeScript side, a generator such as `openapi-typescript` (an npm package, not installed here, so this listing is not run) turns that into types, and the call site stays small:

```ts
// lib/api.ts (not run here)
import type { components } from "./api-types"; // generated from openapi.yaml
type Product = components["schemas"]["Product"];

export async function listProducts(token: string): Promise<Product[]> {
  const res = await fetch(`${process.env.API_URL}/api/products`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return (await res.json()).products;
}
```

A type generator checks the *frontend* against the document, not the running server against it. To close that gap, Ruby can check responses against the same file in CI. This runnable block loads the YAML and verifies real responses against its `required` keys and types (a small subset of what full validators do):

```ruby run
require "rack"
require "json"
require "yaml"

SPEC = YAML.safe_load(<<~YAML)
  Product:
    required: [id, name, price_cents]
    types: { id: Integer, name: String, price_cents: Integer }
YAML

def conforms?(obj, schema)
  missing = schema["required"].reject { |k| obj.key?(k) }
  wrong = schema["types"].reject { |k, t| obj[k].is_a?(Object.const_get(t)) }.keys
  [missing, wrong]
end

good = JSON.parse('{"id":1,"name":"Keyboard","price_cents":4900}')
bad  = JSON.parse('{"id":"1","name":"Keyboard"}')
p conforms?(good, SPEC["Product"])
p conforms?(bad, SPEC["Product"])
```

A real validator gem (for example `openapi_first` or `committee`; neither installed here) does this against the whole document. The idea is the same: the contract is executable.

**Over a real socket.** MockRequest skips the network. Next, the same kind of app is served on a free port by a tiny in-process HTTP server (WEBrick and Puma are not installed in this sandbox, so a `TCPServer` loop stands in) and called with `Net::HTTP`, exactly as a Next.js server component would call it.

```ruby run
require "rack"
require "json"
require "socket"
require "net/http"

app = lambda do |env|
  ok = env["HTTP_AUTHORIZATION"] == "Bearer dev-token-123"
  body = ok ? JSON.generate(products: [{ id: 1, name: "Keyboard", price_cents: 4900 }]) : '{"error":"unauthorized"}'
  [ok ? 200 : 401, { "content-type" => "application/json" }, [body]]
end

server = TCPServer.new("127.0.0.1", 0)           # port 0: the OS picks a free port
port = server.addr[1]
worker = Thread.new do
  while (client = server.accept rescue nil)
    line = client.gets
    method, target, = line.split
    headers = {}
    while (l = client.gets) && l != "\r\n"
      k, v = l.chomp.split(": ", 2)
      headers[k.downcase] = v
    end
    extra = headers.key?("authorization") ? { "HTTP_AUTHORIZATION" => headers["authorization"] } : {}
    status, hdrs, body = app.call(Rack::MockRequest.env_for(target, { method: method }.merge(extra)))
    payload = body.join
    client.write "HTTP/1.1 #{status} #{Rack::Utils::HTTP_STATUS_CODES[status]}\r\n"
    client.write "content-type: #{hdrs['content-type']}\r\ncontent-length: #{payload.bytesize}\r\nconnection: close\r\n\r\n#{payload}"
    client.close
  end
end

http = Net::HTTP.new("127.0.0.1", port)
res = http.get("/api/products", "Authorization" => "Bearer dev-token-123")
puts "#{res.code} #{res['content-type']} #{res.body}"
res = http.get("/api/products")
puts "#{res.code} #{res.body}"

server.close
worker.join
puts "server stopped"
```

## 03 — INTERNAL MECHANICS

Rack is the whole interface: an app is anything that responds to `call(env)` and returns `[status, headers, body]`. `env` is a hash of CGI-style keys, so the header `Authorization` arrives as `HTTP_AUTHORIZATION` and `Origin` as `HTTP_ORIGIN`. Rails adds a middleware stack (`bin/rails middleware` lists it) before routing reaches your controller; `rack-cors` sits at the top of that stack for the reason shown above. With `rails new --api`, the stack drops cookie, session and browser-oriented middleware.

CORS is enforced by the browser. A "simple" request goes out and the browser hides the response if the allow headers are wrong. A request with `Authorization` or JSON `Content-Type` first triggers the preflight `OPTIONS`. Server-to-server calls (a Next.js server component or route handler calling Rails) involve **no CORS at all**; CORS matters only when browser JavaScript calls the API directly.

Where does the token live? Three common patterns: (1) the browser holds a token and calls Rails directly (needs CORS, and the token is reachable from JavaScript); (2) Next.js keeps the token in an `HttpOnly` cookie and calls Rails from the server, so scripts in the page never see it (a route handler acts as a proxy); (3) Rails issues a session cookie on a shared parent domain. Option 2 avoids both CORS and token theft through XSS, at the cost of a Node hop.

## 04 — COMMON MISTAKES

**Forgetting the preflight route.** If an `OPTIONS` request reaches the API handler instead of CORS middleware, it comes back as an unauthenticated 404 or 401 and the browser refuses the real request:

```ruby run
require "rack"
require "json"

api = lambda do |env|
  if env["REQUEST_METHOD"] == "GET"
    [200, { "content-type" => "application/json" }, ['{"ok":true}']]
  else
    [404, { "content-type" => "application/json" }, ['{"error":"not_found"}']]
  end
end
res = Rack::MockRequest.new(api).options("/api/products", "HTTP_ORIGIN" => "http://localhost:3000",
                                        "HTTP_ACCESS_CONTROL_REQUEST_METHOD" => "GET")
puts "preflight status: #{res.status}"
puts "allow-origin header present? #{res.headers.key?('access-control-allow-origin')}"
```

Fix: the `Cors` middleware above answers it first.

**Pointing a container at `localhost`.** Inside Docker Compose each service has its own `localhost`. The Next.js container must use `http://api:3000` (the service name). The failure looks like this:

```ruby run raises
require "net/http"
Net::HTTP.get(URI("http://127.0.0.1:1/api/products"))
```

**Wildcard CORS with credentials.** `Access-Control-Allow-Origin: *` cannot be combined with credentialed requests; list origins explicitly, as above. **Drifting types:** hand-written TypeScript interfaces that nobody checks against the API. Generate them from the contract, and validate responses in the API's CI.

> **WARNING** Never put a long-lived secret in a `NEXT_PUBLIC_*` variable (or any build-time value shipped to the browser). It is embedded in the JavaScript bundle and readable by every visitor. Server-only values (no `NEXT_PUBLIC_` prefix) are not sent to the client.

## 05 — PRODUCTION APPLICATION

Docker Compose for local development and as a model for deployment (YAML listing, not run here):

```yaml
services:
  api:
    build: ./api
    command: bin/rails server -b 0.0.0.0 -p 3000
    environment:
      DATABASE_URL: postgres://postgres:postgres@db:5432/shop
      ALLOWED_ORIGIN: http://localhost:3001
    depends_on:
      db: { condition: service_healthy }
    ports: ["3000:3000"]
  web:
    build: ./web
    command: npm run dev -- -p 3001
    environment:
      API_URL: http://api:3000          # service name, not localhost
    depends_on: [api]
    ports: ["3001:3001"]
  db:
    image: postgres:17
    environment: { POSTGRES_PASSWORD: postgres }
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      retries: 10
```

What to watch for:

- **Version the contract** and make breaking changes additive first (add a field, migrate clients, then remove). The two apps deploy independently, so for a window both versions run.
- **Run contract checks in both CI pipelines**: the API validates responses against the spec; the frontend regenerates types and fails the build on a diff.
- **Timeouts and retries** on every server-to-server call (see [service-boundaries](service-boundaries)); a slow Rails endpoint must not hang the Next.js render.
- **Two toolchains**: pin Ruby (`.ruby-version`) and Node (`.nvmrc` or `.tool-versions`); mise or asdf can manage both. See [ruby-tooling](ruby-tooling).
- **Be balanced**: if the product is mostly server-rendered pages and forms, Rails with Hotwire avoids the whole boundary. If you have a rich client app, native clients or an existing React team, the JSON API split is the standard shape. If one or two real-time features need Node's ecosystem, add a small Node service for just that rather than moving everything.

## Exercise

Extend the `Api` class from section 02 with `POST /api/products` that reads a JSON body `{"name": "...", "price_cents": 123}` and returns 201 with the created product (id 3), or 422 with `{"error": "invalid"}` when `name` is blank or `price_cents` is not a positive Integer. Call it twice through `Rack::MockRequest` with a valid and an invalid body, and print status and body of each.

### Hint
Read the body with `req.body.read`, parse with `JSON.parse`, send it with `mock.post(path, input: json, "CONTENT_TYPE" => "application/json")`, and rescue `JSON::ParserError` as 422 too. Authentication and CORS can stay out of the exercise.

### Check
The valid call prints `201` and a JSON body with `"id":3`; the invalid call prints `422 {"error":"invalid"}`.
