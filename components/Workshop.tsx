'use client';
import { useEffect, useMemo, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { exercises, harness } from '../lib/data';
import { markExercise, useProgress } from '../lib/progress';
const RubyEditor = dynamic(() => import('./RubyEditor').then((m) => m.RubyEditor), { ssr: false, loading: () => <div className="right"><pre className="term">Loading editor…</pre></div> });

const LV = ['', 'Level 1 · Foundations', 'Level 2 · Programming', 'Level 3 · Advanced'];
const key = (id: string) => `rubyforge.code.${id}`;
function parse(out: string) {
  const rows = out.split('\n').filter((l) => /^(PASS|FAIL) /.test(l)).map((l) => ({ ok: l.startsWith('PASS'), text: l.replace(/^(PASS|FAIL) /, '') }));
  const m = out.match(/^RESULT (\d+)\/(\d+)/m);
  return { rows, passed: m ? +m[1] : 0, total: m ? +m[2] : 0, ran: !!m };
}
export function Workshop() {
  const [id, setId] = useState(exercises[0].id);
  const [shown, setShown] = useState(1);
  const [sol, setSol] = useState(false);
  const [res, setRes] = useState<ReturnType<typeof parse> | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [nav, setNav] = useState(false);
  const prog = useProgress();
  const ex = exercises.find((e) => e.id === id)!;
  useEffect(() => { const h = decodeURIComponent(location.hash.slice(1)); if (exercises.some((e) => e.id === h)) setId(h); }, []);
  useEffect(() => { try { setSaved(localStorage.getItem(key(id))); } catch { setSaved(null); } setShown(1); setSol(false); setRes(null); history.replaceState(null, '', `#${id}`); }, [id]);
  const wrap = useCallback((code: string) => `${harness}\n${code}\n\n${ex.tests}\n`, [ex]);
  const onResult = useCallback((out: string) => { const r = parse(out); setRes(r); if (r.ran && r.total > 0 && r.passed === r.total) markExercise(ex.id, ex.title); }, [ex]);
  const code = saved ?? ex.starter;
  const levels = useMemo(() => [1, 2, 3].map((l) => ({ l, items: exercises.filter((e) => e.level === l) })), []);
  const passedN = exercises.filter((e) => prog.ex.includes(e.id)).length;
  return (
    <div className="wk">
      <aside className={`wk-list ${nav ? 'open' : ''}`}>
        <button className="btn small ghost wk-toggle" aria-expanded={nav} onClick={() => setNav(!nav)}>{nav ? 'Hide' : 'Show'} challenges ({passedN}/{exercises.length} passed)</button>
        <div className="wk-items">
          <p className="tag muted" style={{ margin: '4px 0' }}>{passedN} of {exercises.length} passed</p>
          {levels.map(({ l, items }) => (<div key={l}><h2 className="tag" style={{ margin: '14px 0 4px', color: 'var(--ruby-ink)' }}>{LV[l]}</h2>
            {items.map((e) => <button key={e.id} className="wk-item" aria-current={e.id === id ? 'true' : undefined} onClick={() => { setId(e.id); setNav(false); }}>{prog.ex.includes(e.id) ? '✓ ' : ''}{e.title}</button>)}</div>))}
        </div>
      </aside>
      <section className="wk-brief" aria-label="Exercise instructions">
        <span className="tag muted">{LV[ex.level]} · {ex.topic}</span>
        <h2 style={{ fontSize: 26, margin: '4px 0 10px' }}>{ex.title}</h2>
        <div className="wk-md">{ex.instructions.split('\n').map((ln, i) => <p key={i} style={{ margin: '0 0 8px' }}>{ln.split(/(`[^`]+`)/).map((t, k) => t.startsWith('`') ? <code key={k}>{t.slice(1, -1)}</code> : t)}</p>)}</div>
        <h3 className="tag muted" style={{ margin: '16px 0 6px' }}>Hints</h3>
        {ex.hints.slice(0, shown).map((h, i) => <p key={i} style={{ borderLeft: '3px solid var(--ruby)', paddingLeft: 10, margin: '0 0 8px' }}><b>{i + 1}.</b> {h}</p>)}
        {shown < ex.hints.length && <button className="btn small ghost" onClick={() => setShown(shown + 1)}>Show hint {shown + 1} of {ex.hints.length}</button>}
        <h3 className="tag muted" style={{ margin: '16px 0 6px' }}>Solution comparison</h3>
        {!sol ? <button className="btn small ghost" onClick={() => setSol(true)}>Reveal the solution</button> : (
          <div><p className="muted" style={{ fontSize: 15 }}>{ex.explain}</p><pre className="term" style={{ background: '#1B1B1B' }}>{ex.solution}</pre><p className="muted" style={{ fontSize: 13 }}>Compare with your code on the right. A different solution that passes the tests is also a solution.</p></div>)}
      </section>
      <section className="wk-ed" aria-label="Editor and test runner">
        <RubyEditor initial={code} minHeight={300} runLabel="Run tests ▸" label={`${ex.tests.split('check ').length - 1} checks`} wrap={wrap} onResult={onResult} onCode={(v) => { try { localStorage.setItem(key(id), v); } catch { /* ignore */ } }} />
        {res && (
          <div className="wk-res" role="status" aria-live="polite">
            <p style={{ margin: '0 0 6px', font: '700 15px JetBrains Mono' }}>{res.ran ? `${res.passed}/${res.total} checks pass${res.passed === res.total && res.total ? ' · challenge complete' : ''}` : 'The tests did not run: see the terminal for the error.'}</p>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>{res.rows.map((r, i) => <li key={i} style={{ font: '500 13px JetBrains Mono', color: r.ok ? 'var(--fg)' : 'var(--ruby-ink)', overflowWrap: 'anywhere' }}>{r.ok ? '■ PASS' : '✕ FAIL'} {r.text}</li>)}</ul>
          </div>)}
      </section>
    </div>
  );
}
