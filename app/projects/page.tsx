import { PageHead } from '../../components/Sections';
import { ProjectCard } from '../../components/ProjectCard';
import { projects } from '../../lib/data';
export const metadata = { title: 'Projects', description: 'Nineteen projects in three levels: from a calculator and a JSON parser to a distributed job queue and a multi-tenant Rails SaaS.' };
const LV = ['', 'Level 1 · Foundations', 'Level 2 · Application engineering', 'Level 3 · Advanced engineering'];
export default function Page() {
  return (
    <main>
      <PageHead kicker="Project Foundry" title="Build it">Each project has requirements, an architecture, milestones you can tick off on this device, implementation guidance, the tests that define done, and completion criteria.</PageHead>
      <div className="wrap">
        {[1, 2, 3].map((l) => (<section key={l} style={{ marginTop: 36 }}><h2 className="tag" style={{ color: 'var(--ruby-ink)', marginBottom: 10 }}>{LV[l]}</h2><div className="pgrid">{projects.filter((p) => p.kind === 'foundry' && p.level === l).map((p) => <ProjectCard key={p.id} p={p} />)}</div></section>))}
        <section style={{ marginTop: 48 }}><h2 className="tag" style={{ color: 'var(--ruby-ink)', marginBottom: 10 }}>Engineering showcase · seven systems</h2><div className="pgrid">{projects.filter((p) => p.kind === 'gallery').map((p) => <ProjectCard key={p.id} p={p} />)}</div></section>
      </div>
    </main>
  );
}
