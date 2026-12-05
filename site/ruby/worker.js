// Runs Ruby (CRuby 3.3 compiled to WebAssembly) off the main thread. The page kills this worker on timeout.
importScripts(new URL('browser.umd.js', self.location).href);
const { DefaultRubyVM } = self['ruby-wasm-wasi'];
let modPromise = null;
// The compiled module is cached; every run gets a FRESH VM, so constants and methods from one run never leak into the next.
function boot() {
  if (!modPromise) {
    modPromise = (async () => {
      const res = await fetch(new URL('ruby+stdlib.wasm', self.location).href);
      return WebAssembly.compileStreaming(res);
    })();
  }
  return modPromise;
}
async function freshVM() {
  const mod = await boot();
  const { vm } = await DefaultRubyVM(mod);
  vm.eval('require "stringio"; require "json"; require "set"');
  return vm;
}
const WRAP = (code) => `
$__rf_out = StringIO.new
$__rf_old = [$stdout, $stderr]
$stdout = $__rf_out; $stderr = $__rf_out
begin
  eval(<<'__RF_CODE_EOF__', TOPLEVEL_BINDING, "main.rb", 1)
${code}
__RF_CODE_EOF__
  rf_report if respond_to?(:rf_report, true)
rescue Exception => e
  $__rf_out.puts "#{e.class}: #{e.message}"
  bt = e.backtrace.to_a.reject { |l| l.include?("(eval") && false }
  bt.first(4).each { |l| $__rf_out.puts "  from #{l}" }
ensure
  $stdout, $stderr = $__rf_old
end
$__rf_out.string
`;
self.onmessage = async (ev) => {
  const { id, code, op } = ev.data;
  try {
    if (op === 'boot') { await boot(); self.postMessage({ id, ready: true }); return; }
    self.postMessage({ id, status: 'loading' });
    await boot();
    self.postMessage({ id, status: 'running' });
    const vm = await freshVM();
    if (code.includes('__RF_CODE_EOF__')) throw new Error('code contains the reserved heredoc delimiter');
    const out = vm.eval(WRAP(code)).toString();
    self.postMessage({ id, done: true, output: out });
  } catch (e) {
    self.postMessage({ id, done: true, output: 'Runner error: ' + (e && e.message ? e.message : String(e)), error: true });
  }
};
