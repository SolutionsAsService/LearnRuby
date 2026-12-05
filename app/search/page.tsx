import { PageHead } from '../../components/Sections';
import { SearchPage } from '../../components/SearchPage';
export const metadata = { title: 'Search', description: 'Search every lesson, reference entry, concept, exercise, project and diagram.' };
export default function Page() { return <main><PageHead kicker="Search" title="Find anything" /><div className="wrap" style={{ marginTop: 12 }}><SearchPage /></div></main>; }
