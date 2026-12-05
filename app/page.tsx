import Link from 'next/link';
import { Gem } from '../components/Gem';
import { LearningMap } from '../components/LearningMap';
import { CodeLab } from '../components/CodeLab';
import { ProjectCard } from '../components/ProjectCard';
import { Diagram } from '../components/Diagram';
import { SHead } from '../components/Sections';
import { modules, projects, stack, totals } from '../lib/data';
import lab from '../src/generated/lab.json';

const FRAGS = [['def learn(skill)\n  @skills << skill\nend', '-7%', '-2%'], ['users.where(active: true)\n     .order(:name)', '66%', '-5%']];
const SHORT = ['Foundations', 'Programming', 'Advanced', 'Tooling', 'Rails', 'Production Rails', 'Architecture', 'Our stack'];

export default function Home() {
  const t = totals();
  const links = modules.map((m) => ({ href: `/curriculum/${m.id}/`, label: `Module ${m.n}: ${m.title}`, m: `m${m.n}`, n: m.n }));
  return (
    <main>
      <section className="hero" aria-labelledby="h1">
        <div className="wrap grid">
          <div>
            <p className="tag muted" style={{ marginBottom: 14 }}>RubyForge 2.0 · The Ruby engineering workshop</p>
            <h1 id="h1"><span>Write beautiful code.</span><span className="r">Build something real.</span></h1>
            <p className="lead">Learn Ruby. Master Rails. Build production software.</p>
            <div className="cta"><Link className="btn" href="/handbook/variables-constants/">Start learning</Link><Link className="btn ghost" href="/curriculum/">Explore the workshop</Link></div>
            <p className="meta">RUBY 3.x / RAILS 8.x / BACKEND ENGINEERING / OPEN SOURCE<br />{t.lessons} LESSONS · {t.runBlocks} RECORDED RUNS · {t.exercises} CHALLENGES · {t.projects} PROJECTS</p>
          </div>
          <figure className="hero-fig" aria-label="The curriculum as a ruby crystal: eight outer facets, one per module">
            <div className="gem-box">
              <Gem links={links} />
              {FRAGS.map(([c, x, y], i) => <span key={i} className="float" aria-hidden="true" style={{ left: x, top: y, animationDelay: `${i * 1.3}s` }}>{c}</span>)}
            </div>
            <ul className="legend">
              {modules.map((m) => <li key={m.n}><Link href={`/curriculum/${m.id}/`} style={{ ['--m' as string]: `var(--m${m.n})` }}><b>{String(m.n).padStart(2, '0')}</b>{SHORT[m.n - 1]}</Link></li>)}
            </ul>
          </figure>
        </div>
      </section>

      <section className="s wrap" id="map" aria-labelledby="s2"><SHead n="02" title="The learning map">Seven destinations, one route. Hover or focus a node for what you can do after it; completed nodes light ruby.</SHead><span id="s2" /><LearningMap modules={modules} /></section>

      <section className="s wrap" id="lab"><SHead n="03" title="The code laboratory">Read the idea on the left, edit the code on the right, run it. Output appears immediately because each example was run for real when the site was built.</SHead><CodeLab labs={lab as never} /></section>

      <section className="s wrap" id="projects"><SHead n="04" title="Engineering projects">Seven systems you can actually build. Each card is drawn from the project&apos;s own architecture layers.</SHead>
        <div className="pgrid">{projects.filter((p) => p.kind === 'gallery').map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        <p style={{ marginTop: 16 }}><Link className="btn ghost" href="/projects/">All {projects.length} projects, by level</Link></p>
      </section>

      <section className="s wrap" id="real-world"><SHead n="05" title="Ruby in the real world">Where Ruby belongs in a modern stack, and where it does not. Click a component.</SHead>
        <Diagram id="stack" nodes={stack.nodes} edges={stack.edges} viewBox={stack.viewBox ?? [0, 0, 1000, 560]} initial="ruby" />
        <ul className="idx" style={{ marginTop: 24 }}>{stack.choose.slice(0, 4).map((c) => <li key={c.when}><div style={{ padding: 14, border: '1px solid var(--line)', background: 'var(--card)', height: '100%' }}><span className="tag" style={{ color: 'var(--ruby-ink)' }}>Pick {c.pick}</span><p style={{ margin: '6px 0' }}><b>{c.when}</b></p><p className="muted" style={{ margin: 0, fontSize: 15 }}>{c.why}</p></div></li>)}</ul>
        <p style={{ marginTop: 16 }}><Link className="btn ghost" href="/stack/">The whole stack map and the lessons</Link></p>
      </section>
    </main>
  );
}
