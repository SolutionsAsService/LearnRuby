import { PageHead } from '../../components/Sections';
import { Playground } from '../../components/Playground';
export const metadata = { title: 'Ruby Playground', description: 'Write and run Ruby 3.3 in your browser, sandboxed in a Web Worker with a time limit.' };
export default function Page() { return <main><PageHead kicker="Ruby Playground" title="Run Ruby here" /><div className="wrap" style={{ marginTop: 12 }}><Playground /></div></main>; }
