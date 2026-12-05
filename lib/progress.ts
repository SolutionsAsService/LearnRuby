'use client';
import { useSyncExternalStore } from 'react';

type Store = { done: string[]; ex: string[]; ms: string[]; log: { t: number; kind: string; text: string }[] };
const KEY = 'rubyforge.progress.v1';
const empty: Store = { done: [], ex: [], ms: [], log: [] };
let cache: Store = empty;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded) return;
  loaded = true;
  try { const raw = localStorage.getItem(KEY); if (raw) cache = { ...empty, ...JSON.parse(raw) }; } catch { /* private mode: progress stays in memory */ }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* ignore */ } subs.forEach((f) => f()); }

export function useProgress(): Store {
  return useSyncExternalStore(
    (cb) => { subs.add(cb); load(); cb(); return () => { subs.delete(cb); }; },
    () => { load(); return cache; },
    () => empty,
  );
}
const add = (arr: string[], v: string) => (arr.includes(v) ? arr : [...arr, v]);
export function toggleDone(key: string, title: string) {
  load();
  if (cache.done.includes(key)) cache = { ...cache, done: cache.done.filter((k) => k !== key) };
  else cache = { ...cache, done: add(cache.done, key), log: [...cache.log, { t: Date.now(), kind: 'lesson', text: `Finished lesson: ${title}` }] };
  save();
}
export function markExercise(id: string, title: string) {
  load();
  if (cache.ex.includes(id)) return;
  cache = { ...cache, ex: add(cache.ex, id), log: [...cache.log, { t: Date.now(), kind: 'challenge', text: `Passed all tests: ${title}` }] };
  save();
}
export function toggleMilestone(key: string, text: string) {
  load();
  if (cache.ms.includes(key)) cache = { ...cache, ms: cache.ms.filter((k) => k !== key) };
  else cache = { ...cache, ms: add(cache.ms, key), log: [...cache.log, { t: Date.now(), kind: 'project', text }] };
  save();
}
export function addNote(text: string) { load(); cache = { ...cache, log: [...cache.log, { t: Date.now(), kind: 'discovery', text }] }; save(); }
export function removeLog(t: number) { load(); cache = { ...cache, log: cache.log.filter((e) => e.t !== t) }; save(); }
export function resetProgress() { cache = empty; save(); }
