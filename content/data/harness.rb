# RubyForge exercise harness. Loaded before the learner's code and the tests.
$rf_results = []
class RFFail < StandardError; end
def eq(actual, expected)
  raise RFFail, "expected #{expected.inspect}, got #{actual.inspect}" unless actual == expected
end
def truthy(x, msg = nil)
  raise RFFail, (msg || "expected a truthy value, got #{x.inspect}") unless x
end
def raises(klass)
  yield
rescue klass
  true
else
  raise RFFail, "expected #{klass} to be raised, nothing was"
end
def check(name)
  yield
  $rf_results << [name, nil]
rescue RFFail => e
  $rf_results << [name, e.message]
rescue StandardError, NotImplementedError => e
  $rf_results << [name, "#{e.class}: #{e.message}"]
end
# The browser VM never runs at_exit hooks, so the runner calls rf_report explicitly; at_exit covers plain `ruby`.
$rf_reported = false
def rf_report
  return if $rf_reported
  $rf_reported = true
  $rf_results.each { |n, err| puts(err ? "FAIL #{n}: #{err}" : "PASS #{n}") }
  puts "RESULT #{$rf_results.count { |_, e| e.nil? }}/#{$rf_results.size}"
end
at_exit { rf_report }
