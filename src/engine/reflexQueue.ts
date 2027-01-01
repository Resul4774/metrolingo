import type { Lang } from "../data";
import type { ReflexQuestion } from "./jpConjugate";

const MAX_REFLEX_MISTAKES = 40;
const EVENT_NAME = "metro-reflex-mistakes";

function storageKey(lang: Lang): string {
  return `metro/reflex-mistakes/${lang}`;
}

export function loadReflexMistakes(lang: Lang): ReflexQuestion[] {
  try {
    const raw = localStorage.getItem(storageKey(lang));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReflexQuestion[]) : [];
  } catch {
    return [];
  }
}

function saveReflexMistakes(lang: Lang, items: ReflexQuestion[]) {
  try {
    localStorage.setItem(storageKey(lang), JSON.stringify(items));
  } catch {}
  try {
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {}
}

export function recordReflexMistake(
  lang: Lang,
  q: ReflexQuestion,
): ReflexQuestion[] {
  const existing = loadReflexMistakes(lang);
  const filtered = existing.filter((item) => item.id !== q.id);
  const next = [q, ...filtered].slice(0, MAX_REFLEX_MISTAKES);
  saveReflexMistakes(lang, next);
  return next;
}

export function clearReflexMistake(lang: Lang, id: string): ReflexQuestion[] {
  const existing = loadReflexMistakes(lang);
  const next = existing.filter((item) => item.id !== id);
  if (next.length !== existing.length) {
    saveReflexMistakes(lang, next);
  }
  return next;
}

export const REFLEX_MISTAKES_EVENT = EVENT_NAME;
