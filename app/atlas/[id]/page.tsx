import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '../../../components/Sections';
import { Diagram } from '../../../components/Diagram';
import { atlas } from '../../../lib/data';
export const dynamicParams = false;
export function generateStaticParams() { return atlas.map((d) => ({ id: d.id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const d = atlas.find((x) => x.id === id); return d ? { title: d.title, description: d.intro } : {}; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const i = atlas.findIndex((x) => x.id === id); if (i < 0) notFound();
  const d = atlas[i], prev = atlas[i - 1], next = atlas[i + 1];
  return (
    <main>
      <PageHead kicker={`Architecture Atlas · plate ${String(i + 1).padStart(2, '0')}`} title={d.title}>{d.intro}</PageHead>
      <div className="wrap" style={{ marginTop: 12 }}>
        <Diagram id={d.id} nodes={d.nodes} edges={d.edges} viewBox={d.viewBox} notes={d.notes} />
        <nav className="pn" aria-label="Plates">{prev ? <Link href={`/atlas/${prev.id}/`}>← Plate {i}<b>{prev.title}</b></Link> : <span />}{next ? <Link href={`/atlas/${next.id}/`} style={{ marginLeft: 'auto', textAlign: 'right' }}>Plate {i + 2} →<b>{next.title}</b></Link> : <span />}</nav>
      </div>
    </main>
  );
}
