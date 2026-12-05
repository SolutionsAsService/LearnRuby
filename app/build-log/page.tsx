import { PageHead } from '../../components/Sections';
import { BuildLog } from '../../components/BuildLog';
export const metadata = { title: 'Build Log', description: 'Your personal engineering journal: lessons, challenges, project milestones and discoveries, kept in your browser.' };
export default function Page() { return <main><PageHead kicker="Build log" title="Your journal" /><div className="wrap" style={{ marginTop: 12 }}><BuildLog /></div></main>; }
