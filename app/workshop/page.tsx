import { Workshop } from '../../components/Workshop';
export const metadata = { title: 'Code Workshop', description: 'Eighteen graded Ruby challenges with a browser editor, a test runner, hints and solution comparison.' };
export default function Page() { return <main><h1 style={{ position: 'absolute', left: -9999 }}>Code Workshop</h1><Workshop /></main>; }
