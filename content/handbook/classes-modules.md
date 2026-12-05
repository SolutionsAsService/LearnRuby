---
id: classes-modules
title: Classes and modules
track: handbook
module: 2
summary: Classes as objects, class methods versus class-level state, super semantics, and Data and Struct for value objects.
related: [mixins, methods, metaprogramming]
refs:
  - [Ruby docs: Modules and Classes, https://docs.ruby-lang.org/en/3.3/syntax/modules_and_classes_rdoc.html]
  - [Ruby docs: Class, https://docs.ruby-lang.org/en/3.3/Class.html]
  - [Ruby docs: Data, https://docs.ruby-lang.org/en/3.3/Data.html]
version: Ruby 3.3 ; Data requires Ruby 3.2+
---

## 01 — CONCEPT

In Ruby everything you can name is an object, including classes. `class Invoice` is an expression that creates (or reopens) a constant bound to an instance of `Class`; the body runs with `self` set to that class, and `def` inside it defines instance methods. There are no instance-variable declarations: `@total` springs into existence on assignment and reads as `nil` before that. Instance variables are always private; the outside world reaches state only through methods (`attr_reader`, `attr_writer`, `attr_accessor` generate them).

Classes are **open**: you can reopen any class, including `String`, and add methods. That is how Rails's `"cat".pluralize` works, and also why monkey patching is a double-edged tool. Inheritance is single (`class Admin < User`), and multiple behaviours come from **modules**, which are collections of methods and constants that cannot be instantiated. A module is used as a namespace (`Billing::Invoice`), as a mixin (next lesson), or as a home for functions (`Math.sqrt`).

## 02 — IMPLEMENTATION

```ruby run
class Account
  MIN_BALANCE = 0
  @registry = []

  class << self
    attr_reader :registry

    def open(owner, balance = 0)
      new(owner, balance).tap { |a| registry << a }
    end
  end

  attr_reader :owner, :balance

  def initialize(owner, balance = 0)
    @owner = owner
    @balance = balance
  end

  def deposit(amount)
    raise ArgumentError, "amount must be positive" unless amount.positive?

    @balance += amount
    self
  end

  def <=>(other) = balance <=> other.balance
  def to_s = "#{owner}: #{balance}"

  protected

  def secret_code = owner.sum
end

a = Account.open("ann", 10)
b = Account.open("bob")
a.deposit(5).deposit(5)
puts a, b
puts Account.registry.size
puts Account.instance_methods(false).sort.inspect
puts a.instance_variables.inspect
puts Account.class, Account.superclass, Account.ancestors.first(2).inspect
```

1. `@registry = []` inside the class body sets an instance variable **of the class object**. `class << self ... end` opens its singleton class, so `attr_reader :registry` and `def open` become class methods (the same as `def self.open`).
2. `new(owner, balance)` allocates an object and calls `initialize`. `.tap` yields the object and returns it, so `open` returns the account.
3. `deposit` returns `self`, which is what makes `a.deposit(5).deposit(5)` chain.
4. `protected` methods are callable only on other instances of the same class family; `secret_code` is not exposed to the outside.
5. `instance_methods(false)` lists the methods defined directly on `Account`, protected ones included (hence `:secret_code`). The last lines show that `Account` is itself an object of class `Class` with superclass `Object`.

State at class level, and `super`:

```ruby run
class Base
  @@shared = []
  @own = []

  def self.add(item) = @@shared << item
  def self.shared = @@shared
  def self.own = @own

  def initialize(name, *rest)
    @name = name
    @rest = rest
  end

  def describe = "#{@name} #{@rest}"
end

class Child < Base
  def initialize(name, extra)
    super
    @extra = extra
  end

  def describe = "child " + super
end

class Quiet < Base
  def initialize(name)
    super()
  rescue ArgumentError => e
    puts "super() failed: #{e.message}"
    super(name)
  end
end

Base.add(:from_base)
Child.add(:from_child)
p Base.shared, Child.shared
p Base.own, Child.own
puts Child.new("c", 1).describe
Quiet.new("q")
```

`@@shared` is one variable shared by `Base` and all its subclasses, which is rarely what you want. A class-level instance variable (`@own`) belongs to exactly one class and is *not* inherited, so `Child.own` is `nil`. A bare `super` passes **the current method's arguments unchanged**, and `super()` passes none.

Small value objects with `Data`:

```ruby run
Point = Data.define(:x, :y) do
  def +(other) = with(x: x + other.x, y: y + other.y)
  def to_s = "(#{x}, #{y})"
end

a = Point.new(x: 1, y: 2)
b = Point.new(3, 4)
puts a + b
p a
p a == Point.new(1, 2)
p a.frozen?
p a.with(y: 9).to_h
```

`Data.define` (Ruby 3.2+) builds an immutable value class with keyword and positional constructors, equality by value, `with` for copies, and `inspect` and `to_h`. Use `Struct` when you need mutation.

## 03 — INTERNAL MECHANICS

Each object has a class pointer and its instance variables; methods live in the **class**, never in the object. A method call walks `obj.singleton_class`, then the class, then its ancestors (`Class#ancestors` lists the exact order, including mixed-in modules) until a match is found, then `method_missing` is tried. `Class.new` and `class Foo` do the same thing; `Foo.new` calls `allocate` then `initialize`.

`class << self` opens the **singleton class** of an object. Class methods are just singleton methods of the class object, and a subclass's singleton class inherits from its superclass's, which is why `Child.add` works. `@@var` class variables live in the class hierarchy and are shared by every subclass, which is the behaviour the previous example showed and another reason to avoid them.

`def` inside the body of `class` goes to the class; `private` with no arguments sets the default visibility for subsequent definitions in that body, and resets at the next `class` or `end`.

## 04 — COMMON MISTAKES

**Assigning to an attribute you only declared a reader for.**

```ruby run raises
class User
  attr_reader :name

  def initialize(name)
    @name = name
  end

  def rename(new_name)
    name = new_name
    @name
  end
end

u = User.new("ann")
puts u.rename("bob")
u.name = "bob"
```

Two bugs. First, inside `rename`, `name = new_name` creates a **local variable**, not an assignment through the writer, so `@name` stays `"ann"`; write `self.name = ...` (with an `attr_writer`) or `@name = ...`. Second, `u.name = "bob"` raises `NoMethodError` because no `name=` was defined.

**Forgetting `super` in `initialize`**, so the parent's instance variables are never set. **Using `@@` for shared config**, which leaks across subclasses.

> **WARNING** Reopening a core class (`class String; def shout; ...`) changes it globally for every gem in the process. Prefer a refinement or a plain helper module.

## 05 — PRODUCTION APPLICATION

Production classes are small: constructor-injected collaborators, a few public methods, everything else `private`. Use `attr_reader` and keep writers rare. Make value objects (`Money`, `Point`, `DateRange`) with `Data` or frozen `Struct`s and define `==`, `eql?` and `hash` together if you write them by hand, so they work as hash keys.

Modules as namespaces mirror the directory layout under Zeitwerk (`app/models/billing/invoice.rb` defines `Billing::Invoice`), and a mismatched file name is a load error. Avoid class variables and global singletons; use class-level instance variables or a configuration object. Define `inspect` and `to_s` deliberately so that logs and the console show something useful, and never put secrets into `inspect`.

## Exercise

Define `class Temperature` with an `attr_reader :degrees`, an `initialize(degrees)`, a class method `self.freezing` returning `new(0)`, and a `to_s` returning `"#{degrees}C"`. Then define `class Boiling < Temperature` whose `initialize` takes no arguments and calls `super(100)`. `puts` `Temperature.freezing`, `Boiling.new` and `Boiling.superclass`. Finally call `Boiling.freezing` inside `begin/rescue ArgumentError` and print the exception class, then add a comment saying why it fails.

### Hint
Class methods are inherited, and `new` inside `self.freezing` is sent to the receiver. `Boiling.freezing` therefore calls `Boiling.new(0)`, but `Boiling#initialize` takes no arguments.

### Check
Output lines: `0C`, `100C`, `Temperature`, `ArgumentError`.
