import { PageHead } from '../../components/Sections';
import { GraphExplorer } from '../../components/GraphExplorer';
import { graph } from '../../lib/data';
export const metadata = { title: 'Knowledge Graph and Concept Explorer', description: 'Explore how Ruby and Rails concepts connect: classes, objects, methods, modules, mixins, metaprogramming and more.' };
export default function Page() { return <main><PageHead kicker="Knowledge graph · concept explorer" title="How concepts connect">{graph.nodes.length} concepts, {graph.edges.length} relations. Start from Classes, click a node to move the focus, and open the full graph when you want the whole map.</PageHead><div className="wrap" style={{ marginTop: 16 }}><GraphExplorer /></div></main>; }
