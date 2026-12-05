import Link from 'next/link';
import { PageHead } from '../../components/Sections';
import { totals, runs } from '../../lib/data';
export const metadata = { title: 'About and method', description: 'How RubyForge is built, what is verified, and what is not yet done.' };
export default function Page() {
  const t = totals();
  return (
    <main>
      <PageHead kicker="About" title="How this is made">RubyForge is an open-source Ruby and Rails workshop. This page says what is real and what is still outline.</PageHead>
      <div className="wrap body" style={{ maxWidth: 800 }}>
        <h2>What is verified</h2>
        <ul>
          <li>Every <b>run</b> block in the {t.lessons} lessons ({t.runBlocks} blocks) was executed on Ruby {runs.ruby} when the site was built, and the output you see is that run’s output. A check re-runs them all and fails the build if anything differs.</li>
          <li>All {t.exercises} Workshop exercises: the reference solution passes every test and the starter fails them.</li>
          <li>The {t.reference} reference entries marked “{"=>"}” were run; the others say “not run here”.</li>
          <li>Colour pairs are measured: text pairs against their ratios, and the eight module hues are at least 30 ΔE76 apart in both the dark and the paper zone.</li>
        </ul>
        <h2>What is not</h2>
        <ul>
          <li>Rails 8 behaviour that needs a running server (Action Cable over a socket, deployment, Kamal) is described, and labelled “not run here”.</li>
          <li>This Ruby build has no YJIT, so nothing in the site claims a YJIT speed-up.</li>
          <li>Of the {`${t.lessons}`} lessons planned across eight modules, the rest of the curriculum topics are outlines and are marked so.</li>
          <li>The browser runner is CRuby 3.3 compiled to WebAssembly, in a Worker killed after 8 seconds. It is a teaching sandbox, not a security boundary for a multi-user server; a server-side runner would need containers with resource limits and was not built.</li>
        </ul>
        <h2>Stack decisions</h2>
        <p>The master prompt names Next.js, TypeScript, Tailwind, shadcn/ui, Framer Motion, D3, MDX, Monaco and PostgreSQL. This build uses Next.js (static export) with TypeScript, D3 (force layout), and Markdown content with a build step; it replaces Tailwind and shadcn/ui with a small token-based stylesheet (semantic tokens in the shadcn style), Framer Motion with CSS, Monaco with CodeMirror 6 (smaller and usable on a phone), and has no database: progress lives in your browser. See <Link href="https://github.com/SolutionsAsService/LearnRuby/blob/main/DESIGN-LOG.md">DESIGN-LOG.md</Link>.</p>
        <p>Progress, challenges passed and your journal are stored in this browser only.</p>
      </div>
    </main>
  );
}
