import { PageHead } from '../../components/Sections';
import { ReferenceDesk } from '../../components/ReferenceDesk';
import { reference } from '../../lib/data';
export const metadata = { title: 'Ruby Reference Desk', description: 'Searchable reference: Enumerable, String, Array, Hash, core classes, standard library, Bundler, Rake, Rails commands, patterns and performance tips.' };
export default function Page() { return <main className="zone-paper"><PageHead kicker="Reference desk" title="Look it up">{reference.length} entries. Examples marked with “{"=>"}” were run on Ruby 3.3 and their results recorded.</PageHead><div className="wrap" style={{ marginTop: 16 }}><ReferenceDesk /></div></main>; }
