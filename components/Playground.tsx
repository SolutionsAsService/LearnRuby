'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { b64 } from './Diagram';
const RubyEditor = dynamic(() => import('./RubyEditor').then((m) => m.RubyEditor), { ssr: false, loading: () => <div className="right"><pre className="term">Loading editor…</pre></div> });
const DEFAULT = `# Edit me, then press Run (Ctrl+Enter).\nSquare = Struct.new(:side) do\n  def area = side * side\nend\n\n[1, 2, 3].each { |n| puts "#{n} -> #{Square.new(n).area}" }\nputs RUBY_VERSION\n`;
const unb64 = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
export function Playground() {
  const [code, setCode] = useState<string | null>(null);
  const [cur, setCur] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { const m = location.hash.match(/c=([^&]+)/); try { setCode(m ? unb64(m[1]) : DEFAULT); } catch { setCode(DEFAULT); } }, []);
  if (code === null) return <pre className="term">Loading…</pre>;
  return (
    <div>
      <div className="lab" style={{ gridTemplateColumns: '1fr' }}>
        <div className="left" style={{ borderRight: 0, borderBottom: '1px solid var(--line)' }}>
          <p style={{ margin: 0 }}>Real CRuby 3.3 compiled to WebAssembly, running in a Web Worker. The worker is stopped after 8 seconds, and Ruby gets no network, files or page access. Standard library: <code>json</code>, <code>set</code>, <code>stringio</code> and the rest of the default gems; Rails gems are not loaded.</p>
          <p style={{ margin: '10px 0 0' }}><button className="btn small ghost" onClick={() => { const url = `${location.origin}${location.pathname}#c=${b64(cur || code)}`; history.replaceState(null, '', url); navigator.clipboard?.writeText(url); setMsg('Link to this program copied.'); }}>Copy link to this program</button> <span className="status" role="status">{msg}</span></p>
        </div>
        <RubyEditor initial={code} minHeight={340} onCode={setCur} label="ruby 3.3 · wasm" />
      </div>
    </div>
  );
}
