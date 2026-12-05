import Link from 'next/link';
import { byTrack, lessonById, lessonUrl, moduleOf, type Lesson, type Track } from '../lib/data';
import { BodyEnhancer, DoneButton, TrackNav } from './LessonClient';

const TRACK_NAME: Record<Track, [string, string]> = { handbook: ['The Ruby Handbook', '/handbook/'], rails: ['Rails Foundry', '/rails/'], stack: ['Ruby in the stack', '/stack/'] };
export function LessonView({ l }: { l: Lesson }) {
  const all = byTrack(l.track); const i = all.findIndex((x) => x.id === l.id);
  const prev = all[i - 1], next = all[i + 1]; const mod = moduleOf(l.module);
  const related = l.related.map((r) => lessonById(r)).filter(Boolean) as Lesson[];
  const [tn, tu] = TRACK_NAME[l.track];
  return (
    <div className="zone-paper" style={{ ['--m' as string]: `var(--m${l.module})` }}>
      <BodyEnhancer />
      <div className="wrap">
        <p className="crumbs"><Link href={tu}>{tn}</Link> / Module {String(l.module).padStart(2, '0')} {mod ? `· ${mod.title}` : ''}</p>
        <header className="lesson-h">
          <h1>{l.title}</h1>
          <p className="sub">{l.summary}</p>
          <p className="mono" style={{ fontSize: 13, marginTop: 10, color: 'var(--muted)' }}>{l.stats.words.toLocaleString('en-US')} words · {l.stats.runBlocks} examples run for real{l.stats.staticRuby ? ` · ${l.stats.staticRuby} shown without running` : ''} · {l.version || 'Ruby 3.3'}</p>
        </header>
        <div className="lesson-grid">
          <aside>
            <TrackNav items={all.map((x) => ({ id: x.id, title: x.title, track: x.track }))} current={l.id} base={tu} />
            <nav className="side-nav toc" aria-label="On this page"><h2>On this page</h2>{l.toc.map((t) => <a key={t.n} href={`#s${t.n}`}>{t.n} {t.title}</a>)}{l.exercise && <a href="#exercise">Exercise</a>}</nav>
          </aside>
          <article className="manual body">
            {l.sections.map((s) => (
              <section key={s.n} id={`s${s.n}`} className="sec"><h2><span className="n">{s.n} —</span> {s.title}</h2><div dangerouslySetInnerHTML={{ __html: s.html }} /></section>
            ))}
            {l.exercise && (
              <section id="exercise" className="exercise"><h2>Exercise</h2><div dangerouslySetInnerHTML={{ __html: l.exercise.task }} />
                {l.exercise.hint && <details><summary>Hint</summary><div dangerouslySetInnerHTML={{ __html: l.exercise.hint }} /></details>}
                {l.exercise.check && <details><summary>How to check</summary><div dangerouslySetInnerHTML={{ __html: l.exercise.check }} /></details>}
              </section>
            )}
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}><DoneButton k={`${l.track}/${l.id}`} title={l.title} /><Link className="btn small ghost" href="/playground/">Open the playground</Link></div>
            {(related.length > 0 || l.refs.length > 0) && (
              <div style={{ marginTop: 28 }}>
                {related.length > 0 && (<><h3>Related concepts</h3><ul className="chips">{related.map((r) => <li key={r.id}><Link href={lessonUrl(r)}>{r.title}</Link></li>)}</ul></>)}
                {l.refs.length > 0 && (<><h3>Official documentation</h3><ul>{l.refs.map((r) => <li key={r.url}><a href={r.url} rel="noopener" target="_blank">{r.title}</a></li>)}</ul></>)}
              </div>
            )}
            <nav className="pn" aria-label="Previous and next lesson">
              {prev ? <Link href={lessonUrl(prev)}>← Previous<b>{prev.title}</b></Link> : <span />}
              {next ? <Link href={lessonUrl(next)} style={{ textAlign: 'right', marginLeft: 'auto' }}>Next →<b>{next.title}</b></Link> : <span />}
            </nav>
          </article>
        </div>
      </div>
    </div>
  );
}
