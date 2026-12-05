'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
const RubyEditor = dynamic(() => import('./RubyEditor').then((m) => m.RubyEditor), { ssr: false, loading: () => <div className="right"><pre className="term">Loading editor…</pre></div> });

type Lab = { id: string; concept: string; objective: string; steps: string[]; code: string; output: string };
export function CodeLab({ labs }: { labs: Lab[] }) {
  const [i, setI] = useState(0);
  const l = labs[i];
  return (
    <div className="lab">
      <div className="left">
        <div role="tablist" aria-label="Examples" className="chips">
          {labs.map((x, k) => <button key={x.id} role="tab" aria-selected={k === i} className="btn small ghost" style={k === i ? { borderColor: 'var(--ruby)', color: 'var(--ruby-ink)' } : undefined} onClick={() => setI(k)}>{x.concept.split(' ')[0]}</button>)}
        </div>
        <p className="tag muted" style={{ marginTop: 18 }}>Concept</p>
        <h3>{l.concept}</h3>
        <p><b>Objective.</b> {l.objective}</p>
        <ol>{l.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        <p className="muted" style={{ fontSize: 15, marginTop: 14 }}>The output shown first was recorded from Ruby 3.3.6 when the site was built. Run executes your edit in a sandboxed WebAssembly Ruby 3.3.3 inside this page (no threads), so output can differ in rare cases.</p>
      </div>
      <RubyEditor initial={l.code} initialOutput={l.output} label="ruby 3.3" />
    </div>
  );
}
