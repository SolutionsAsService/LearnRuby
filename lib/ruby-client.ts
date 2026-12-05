'use client';
// Browser-side Ruby: CRuby on WebAssembly, in a Web Worker that is killed after a timeout.
// The page never evaluates Ruby itself: the worker is the isolation boundary (no DOM, no storage, no network
// access granted to the Ruby VM, memory bounded by the WASM heap).
export const TIMEOUT_MS = 8000;
type Status = (s: 'loading' | 'running') => void;
let worker: Worker | null = null;
let seq = 0;

function spawn() {
  worker = new Worker('/ruby/worker.js');
  return worker;
}
export function warm() { if (!worker) { const w = spawn(); w.postMessage({ id: 0, op: 'boot' }); } }
export function runRuby(code: string, onStatus?: Status, timeout = TIMEOUT_MS): Promise<{ output: string; timedOut?: boolean }> {
  const w = worker ?? spawn();
  const id = ++seq;
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => { w.terminate(); worker = null; resolve({ output: `Stopped: the program ran longer than ${timeout / 1000} s, so the worker was terminated.`, timedOut: true }); }, timeout); };
    const on = (ev: MessageEvent) => {
      if (ev.data.id !== id) return;
      if (ev.data.status === 'loading') { clearTimeout(timer); onStatus?.('loading'); return; }
      if (ev.data.status === 'running') { onStatus?.('running'); arm(); return; }
      if (ev.data.done) { clearTimeout(timer); w.removeEventListener('message', on); resolve({ output: ev.data.output }); }
    };
    w.addEventListener('message', on);
    w.postMessage({ id, code });
  });
}
