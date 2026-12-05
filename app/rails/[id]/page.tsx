import { notFound } from 'next/navigation';
import { byTrack, lessonByKey } from '../../../lib/data';
import { LessonView } from '../../../components/LessonView';

export const dynamicParams = false;
export function generateStaticParams() { return byTrack('rails').map((l) => ({ id: l.id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) { const l = lessonByKey('rails', (await params).id); return l ? { title: l.title, description: l.summary } : {}; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const l = lessonByKey('rails', (await params).id); if (!l) notFound(); return <LessonView l={l} />; }
