'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { makeEditor } from '../lib/editor';
import { runRuby, warm } from '../lib/ruby-client';

/** Editor + Run + terminal. `initialOutput` is the output recorded by the build from a real run of `initial`. */
export function RubyEditor({ initial, initialOutput, minHeight = 260, onResult, wrap, onCode, runLabel = 'Run ▸', label = 'ruby' }: { initial: string; initialOutput?: string; minHeight?: number; onResult?: (out: string) => void; wrap?: (code: string) => string; onCode?: (code: string) => void; runLabel?: string; label?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const ed = useRef<ReturnType<typeof makeEditor> | null>(null);
  const [out, setOut] = useState(initialOutput ?? '');
  const [rec, setRec] = useState(!!initialOutput);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const codeRef = useRef(initial);

  const run = useCallback(async () => {
    if (busy) return;
    setBusy(true); setRec(false); setStatus('Starting Ruby (first run downloads the WebAssembly runtime, about 36 MB, cached afterwards)…');
    const src = ed.current ? ed.current.get() : codeRef.current;
    const r = await runRuby(wrap ? wrap(src) : src, (s) => setStatus(s === 'loading' ? 'Loading Ruby…' : 'Running…'));
    setOut(r.output); setStatus(r.timedOut ? 'Timed out' : 'Done'); setBusy(false); onResult?.(r.output);
  }, [busy, onResult]);
  const runRef = useRef(run); runRef.current = run;

  useEffect(() => {
    if (!host.current) return;
    ed.current = makeEditor(host.current, initial, (v) => { codeRef.current = v; onCode?.(v); }, () => runRef.current());
    return () => ed.current?.destroy();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ed.current && ed.current.get() !== initial) { ed.current.set(initial); codeRef.current = initial; setOut(initialOutput ?? ''); setRec(!!initialOutput); setStatus(''); } }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (initialOutput !== undefined) { setOut(initialOutput); setRec(true); } }, [initialOutput]);

  return (
    <div className="right">
      <div className="bar-row">
        <button className="btn small" onClick={run} disabled={busy} onPointerEnter={warm} onFocus={warm}>{busy ? 'Running…' : runLabel}</button>
        <button className="btn small ghost" onClick={() => { ed.current?.set(initial); setOut(initialOutput ?? ''); setRec(!!initialOutput); }}>Reset</button>
        <span className="status" role="status" aria-live="polite">{status || (rec ? 'Recorded output from a real Ruby run. Edit and press Run.' : `${label} · Ctrl+Enter runs`)}</span>
      </div>
      <div className="ed" ref={host} style={{ minHeight }} />
      <pre className="term" aria-label="Terminal output" aria-live="polite"><span className="p">$ ruby main.rb{'\n'}</span>{out}</pre>
    </div>
  );
}
