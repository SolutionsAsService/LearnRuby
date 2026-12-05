import lessonsJson from '../src/generated/lessons.json';
import curriculumJson from '../src/generated/curriculum.json';
import projectsJson from '../src/generated/projects.json';
import exercisesJson from '../src/generated/exercises.json';
import referenceJson from '../src/generated/reference.json';
import atlasJson from '../src/generated/atlas.json';
import graphJson from '../src/generated/graph.json';
import stackJson from '../src/generated/stack.json';
import runsJson from '../src/generated/runs.json';
import harnessJson from '../src/generated/harness.json';

export type Track = 'handbook' | 'rails' | 'stack';
export type Lesson = { id: string; track: Track; module: number; title: string; summary: string; related: string[]; refs: { title: string; url: string }[]; version: string; sections: { n: string; title: string; html: string }[]; exercise: { task: string; hint: string; check: string } | null; stats: { runBlocks: number; staticRuby: number; words: number }; toc: { n: string; title: string }[] };
export type Topic = { name: string; lesson: string | null; track: Track | null };
export type Module = { n: number; id: string; title: string; short: string; summary: string; hours: number; outcome: string; journey?: string | null; journeyOrder?: number; topics: Topic[]; projects: string[] };
export type Project = { id: string; title: string; kind: 'gallery' | 'foundry'; level: number; difficulty: number; hours: number; summary: string; requires: string[]; objectives: string[]; architecture: { layer: string; parts: string[] }[]; requirements: string[]; milestones: { title: string; work: string; done_when: string }[]; guidance: string; guidanceHtml: string; testsHtml: string; tests: string; completion: string[]; modules: number[] };
export type Exercise = { id: string; title: string; level: number; topic: string; instructions: string; starter: string; tests: string; hints: string[]; solution: string; explain: string };
export type RefEntry = { id: string; group: string; name: string; signature: string; summary: string; example: string; run?: boolean; output?: string; note?: string; see?: string; doc: string };
export type DNode = { id: string; label: string; sub?: string; kind: string; x: number; y: number; w: number; h: number; desc: string; detail: string; try?: string; lesson?: string; ruby?: string };
export type DEdge = { from: string; to: string; label?: string; dashed?: boolean };
export type Diagram = { id: string; title: string; intro: string; viewBox: number[]; nodes: DNode[]; edges: DEdge[]; notes: string[] };

export const lessons = lessonsJson as unknown as Lesson[];
export const modules = (curriculumJson as unknown as Module[]).slice().sort((a, b) => a.n - b.n);
export const projects = projectsJson as unknown as Project[];
export const exercises = exercisesJson as unknown as Exercise[];
export const reference = referenceJson as unknown as RefEntry[];
export const atlas = atlasJson as unknown as Diagram[];
export const graph = graphJson as unknown as { nodes: { id: string; label: string; group: string; summary: string; lesson?: string; example?: string; application?: string; output?: string }[]; edges: { source: string; target: string; label: string }[] };
export const stack = stackJson as unknown as { nodes: DNode[]; edges: DEdge[]; choose: { when: string; pick: string; why: string }[]; patterns: { name: string; use: string; avoid: string; note: string }[]; viewBox?: number[] };
export const harness = (harnessJson as { text: string }).text;
export const runs = runsJson as { ruby: string; runs: Record<string, unknown[]> };

export const lessonUrl = (l: { track: Track; id: string }) => `/${l.track}/${l.id}/`;
export const lessonByKey = (track: Track, id: string) => lessons.find((l) => l.track === track && l.id === id);
export const lessonById = (id: string) => lessons.find((l) => l.id === id);
export const byTrack = (t: Track) => lessons.filter((l) => l.track === t);
export const moduleOf = (n: number) => modules.find((m) => m.n === n);
export const totals = () => ({ lessons: lessons.length, runBlocks: lessons.reduce((a, l) => a + l.stats.runBlocks, 0), exercises: exercises.length, projects: projects.length, reference: reference.length, diagrams: atlas.length, concepts: graph.nodes.length });
