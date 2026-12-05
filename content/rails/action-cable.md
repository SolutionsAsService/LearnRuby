---
id: action-cable
title: Real-time features with Action Cable
track: rails
module: 6
summary: Push data to browsers over WebSockets with connections, channels and broadcasts, and test the server side without a socket.
related: [background-jobs, authentication, testing, deployment, controllers]
refs:
  - [Rails Guides: Action Cable Overview, https://guides.rubyonrails.org/action_cable_overview.html]
  - [Rails Guides: Testing Rails Applications (Testing Action Cable), https://guides.rubyonrails.org/testing.html]
  - [Rails API: ActionCable::Channel::Base, https://api.rubyonrails.org/classes/ActionCable/Channel/Base.html]
  - [Rails API: ActionCable::Channel::TestCase, https://api.rubyonrails.org/classes/ActionCable/Channel/TestCase.html]
version: Rails 8.1 on Ruby 3.3. Solid Cable is mentioned only as the guide's database-backed adapter.
---

## 01 — CONCEPT

HTTP is request and response: the browser asks, the server answers, and the server cannot speak first. For a chat message, a live notification or a progress bar you want the server to **push**. A WebSocket is a long-lived connection the browser opens once and both sides can write to. **Action Cable** is the Rails layer on top of it.

It has four ideas, all from the Action Cable guide:

- A **connection** is created for every accepted WebSocket. It is where you identify who is connected (the current user) or reject the socket.
- A **channel** is a controller-like class that a client **subscribes** to. One connection can hold many subscriptions.
- A **stream** ties a subscription to a named **broadcasting**. Anything broadcast to that name goes to everyone streaming from it.
- A **broadcast** is publish and subscribe: the publisher does not know who is listening, and a client that connects later does not receive past messages (the guide says broadcastings are "purely an online queue").

The consumer side is JavaScript in the browser, which cannot run here. The server side is plain Ruby, and much of it can be exercised without opening a socket.

## 02 — IMPLEMENTATION

Block 1 defines a channel, configures the `:test` subscription adapter (an in-memory recorder, the one a real app's `test` environment uses) and publishes two broadcasts.

```ruby run
require "action_cable"

ActionCable.server.config.cable = { "adapter" => "test" }
ActionCable.server.config.logger = Logger.new(nil)

class RoomChannel < ActionCable::Channel::Base
  def subscribed = stream_from("room_#{params[:id]}")

  def speak(data)
    ActionCable.server.broadcast("room_#{params[:id]}", { body: data["body"] })
  end

  def helper_that_leaked = nil

  private

  def audit_log = nil
end

p RoomChannel.action_methods.to_a.sort

ActionCable.server.broadcast("room_1", { body: "hello" })
ActionCable.server.broadcast("room_1", { body: "again", at: 1 })
p ActionCable.server.pubsub.broadcasts("room_1")
p ActionCable.server.pubsub.broadcasts("room_2")
puts ActionCable.server.pubsub.class
```

1. `subscribed` runs when a client subscribes; `stream_from "room_..."` names the broadcasting this subscription listens to.
2. `speak(data)` is an **action** the client can call. `data` arrives with string keys.
3. `ActionCable.server.broadcast(name, payload)` serializes the payload to JSON and gives it to the subscription adapter. The `:test` adapter just stores the strings, so `broadcasts("room_1")` returns two JSON strings, and an unused name returns `[]`.
4. `action_methods` lists what a client may invoke: the **public** methods. `helper_that_leaked` is in the list, `audit_log` is not.

## 03 — INTERNAL MECHANICS

The server holds one **pubsub** object, built from the adapter named in `config/cable.yml` for the current environment (`async`, `test`, `redis` and others; the guide also describes the database-backed Solid Cable adapter). When a client subscribes, the server instantiates your channel and calls `subscribed`; `stream_from` registers a callback on the pubsub object. When anyone calls `broadcast`, the adapter delivers the message to every callback for that name, in every server process, and each one writes it to its WebSocket. That is why a multi-process deployment needs a shared adapter: the `async` adapter, per the guide, only works inside one process.

The lifecycle is therefore: connect (identify), subscribe (`subscribed`, may `reject`), receive actions (`perform` calls a public method by name), disconnect (`unsubscribed`). `reject` in `subscribed` refuses the subscription without closing the connection.

Block 2 tests the server half. `ActionCable::Connection::TestCase` and `ActionCable::Channel::TestCase` run connection and channel code with a stub socket. The script runs the Minitest suite in-process and drops the timing line so the output stays the same on every run.

```ruby run
require "action_cable"
require "action_cable/channel/test_case"
require "action_cable/connection/test_case"
require "minitest"
require "stringio"

ActionCable.server.config.cable = { "adapter" => "test" }
ActionCable.server.config.logger = Logger.new(nil)

module ApplicationCable
  class Connection < ActionCable::Connection::Base
    identified_by :current_user

    def connect
      token = request.params[:token]
      token == "good" ? self.current_user = "ada" : reject_unauthorized_connection
    end
  end
end

class ChatChannel < ActionCable::Channel::Base
  def subscribed
    reject unless params[:room].present?
    stream_from "chat_#{params[:room]}"
  end

  def speak(data)
    ActionCable.server.broadcast("chat_#{params[:room]}", { body: data["body"] })
  end
end

class ConnectionTest < ActionCable::Connection::TestCase
  tests ApplicationCable::Connection

  def test_connects_with_token
    connect params: { token: "good" }
    assert_equal "ada", connection.current_user
  end

  def test_rejects_without_token
    assert_reject_connection { connect }
  end
end

class ChatChannelTest < ActionCable::Channel::TestCase
  tests ChatChannel

  def test_streams_from_room
    subscribe room: "lobby"
    assert subscription.confirmed?
    assert_has_stream "chat_lobby"
  end

  def test_rejects_without_room
    subscribe
    assert subscription.rejected?
  end

  def test_speak_broadcasts
    subscribe room: "lobby"
    assert_broadcast_on("chat_lobby", body: "hi") { perform :speak, body: "hi" }
  end
end

$stdout = StringIO.new
Minitest.run(["--seed", "1"])
report = $stdout.string
$stdout = STDOUT
puts report.lines.reject { |l| l.start_with?("Finished in") }.join
```

## 04 — COMMON MISTAKES

**Mistake 1: using Action Cable with no server configuration.** Broadcasting needs a configured server (logger and subscription adapter). In a Rails app the framework supplies the logger and reads the adapter from `config/cable.yml`; in a bare script the first thing missing is the logger, and the failure is a `NoMethodError` rather than a helpful message:

```ruby run raises
require "action_cable"

ActionCable.server.broadcast("chat_lobby", { body: "hi" })
```

Fix: configure the server (block 1 sets the logger and adapter in code; a Rails app gets both from its configuration and `config/cable.yml`).

**Mistake 2: leaking a public method as an action.** Every public method on a channel can be called by a client with `perform`. Block 1 listed `helper_that_leaked` among the actions. Helpers belong under `private`, and anything an action does to data must still check that the **current user** may do it, because `params` and `data` come from the browser.

> **WARNING** A channel is a public endpoint. Authenticate in `ApplicationCable::Connection#connect`, authorize in `subscribed` (reject streams the user may not read) and never trust a room id or record id from `params` without checking it.

## 05 — PRODUCTION APPLICATION

The listings below need a running server and a browser, so they are **not run here**. They follow the Action Cable guide and the Rails 8 authentication generator's connection template.

```ruby
# app/channels/application_cable/connection.rb (generated by the authentication generator)
module ApplicationCable
  class Connection < ActionCable::Connection::Base
    identified_by :current_user

    def connect
      set_current_user || reject_unauthorized_connection
    end

    private
      def set_current_user
        if session = Session.find_by(id: cookies.signed[:session_id])
          self.current_user = session.user
        end
      end
  end
end
```

```ruby
# app/channels/chat_channel.rb
class ChatChannel < ApplicationCable::Channel
  def subscribed
    room = Room.find(params[:room_id])
    reject unless room.members.include?(current_user)
    stream_for room
  end
end

# anywhere in the app (a model callback, a controller, a job)
ChatChannel.broadcast_to(room, { body: message.body })
```

```javascript
// app/javascript/channels/consumer.js
import { createConsumer } from "@rails/actioncable"
export default createConsumer()   // connects to /cable by default
```

What to watch in production:

- **Shared adapter.** Use a cross-process adapter (the guide lists Redis, PostgreSQL and the database-backed Solid Cable), not `async`, as soon as you run more than one process.
- **Origins.** Action Cable only accepts requests from allowed origins; set `config.action_cable.allowed_request_origins` for your domains. Disabling forgery protection is possible but is a deliberate security trade.
- **Capacity.** Every open socket is a held connection. Deploy the cable server as part of capacity planning; the guide says running it standalone is recommended in production.
- **Broadcast from jobs.** Do the slow work in a background job and broadcast the result when it finishes, so a request never waits on it (see the background-jobs lesson).
- **Mount path.** `/cable` by default; change it with `config.action_cable.mount_path` and pass the same path to `createConsumer`.

## Exercise

Write a `NotificationsChannel` that streams from `"notifications_#{params[:user_id]}"` and rejects the subscription when `user_id` is missing. Using the `:test` adapter, subscribe once with `user_id: "7"` and once without, and print `subscription.confirmed?` and `subscription.rejected?` after each. Then broadcast `{ text: "hi" }` to `"notifications_7"` and print the recorded broadcasts.

### Hint

Copy the structure of `ChatChannelTest` from block 2; `subscribe` with and without keyword arguments, then call `ActionCable.server.broadcast` and read `ActionCable.server.pubsub.broadcasts`.

### Check

The two subscriptions print `true false` and `false true`, and the broadcast list is `["{\"text\":\"hi\"}"]`.
