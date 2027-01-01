import { createContext, useContext, useLayoutEffect, useState } from "react";
import type { Card, WritingCharacter } from "../data";
import type { State } from "../db/storage";
import type { ReflexCategory, ReflexQuestion } from "./jpConjugate";
import type { Round } from "../modules/flashcards/Session";
import type { GrammarRound } from "../modules/grammar/Grammar";
import type { UnitTestRound } from "../modules/unit-test/UnitTest";

export type NodeKind =
  | "kana"
  | "vocab"
  | "grammar"
  | "reflex"
  | "story"
  | "listen"
  | "roleplay"
  | "exam";

export type VocabLessonPayload = {
  title: string;
  unitTitle: string;
  cards: Card[];
  kanji?: WritingCharacter[];
};

export type PlaylistMeta = {
  tempo: 3 | 6 | 12;
  items: Destination[];
  index: number;
};

export type Destination = {
  title: string;
  shortLabel?: string;
  nodeKind?: NodeKind;
  path: string;
  round?: Round;
  vocabLesson?: VocabLessonPayload;
  kanaLessonId?: string;
  grammar?: GrammarRound;
  roleplayId?: string;
  unitTest?: UnitTestRound;
  story?: string;
  listening?: { wordIds: string[]; storyIds: string[] };
  reflexCategory?: ReflexCategory;
  reflexLevel?: string;
  reflexQuestions?: ReflexQuestion[];
  mode?: string;
  character?: string;
  step?: string;
  timed?: boolean;
  reverse?: boolean;
  playlist?: PlaylistMeta;
  recap?: boolean;
  silentSubstitute?: boolean;
};

export type Run = Destination & {
  id: string;
  fields: Record<string, unknown>;
  done?: boolean;
  updated?: number;
};

const key = (s: State) => "metro/" + s.epoch + "/" + s.lang + "/";
// Each attempt has its own URL and checkpoint. Keep the newest drafts bounded,
// including completed attempts retained for browser back/forward navigation.
const memory = new Map<string, Run>();
const pointers = new Map<string, string>();

export function loadRun(s: State, id: string | null): Run | undefined {
  const prefix = key(s);
  try {
    const name = prefix + (id ?? localStorage.getItem(prefix));
    return (
      memory.get(name) ??
      JSON.parse(localStorage.getItem(name) ?? "null") ??
      undefined
    );
  } catch {
    return memory.get(prefix + (id ?? pointers.get(prefix)));
  }
}

function prune() {
  const drafts = Object.keys(localStorage).filter((k) =>
    /^metro\/\d+\/(en|jp)\/.+/.test(k),
  );
  if (drafts.length < 18) return;
  const oldest = drafts
    .map((name) => ({
      name,
      time: JSON.parse(localStorage.getItem(name)!).updated ?? 0,
    }))
    .sort((a, b) => a.time - b.time);
  for (const { name } of oldest.slice(0, -14)) {
    const prefix = name.slice(0, name.lastIndexOf("/") + 1);
    if (prefix + localStorage.getItem(prefix) !== name)
      localStorage.removeItem(name);
  }
}

export function begin(s: State, target: Destination) {
  const run = { ...target, id: crypto.randomUUID(), fields: {} };
  try {
    prune();
  } catch {}
  persist(s, run);
  return run;
}

export function persist(s: State, run: Run) {
  const prefix = key(s),
    name = prefix + run.id;
  run.updated = Date.now();
  try {
    localStorage.setItem(name, JSON.stringify(run));
    if (!run.done) localStorage.setItem(prefix, run.id);
    memory.delete(name);
  } catch {
    memory.set(name, run);
    if (!run.done) pointers.set(prefix, run.id);
    window.dispatchEvent(new Event("draft-unavailable"));
  }
}

const pending = new Set<Run>();
function schedule(s: State, run: Run) {
  if (pending.has(run)) return;
  pending.add(run);
  queueMicrotask(() => {
    pending.delete(run);
    persist(s, run);
  });
}

export const SessionContext = createContext<{ state: State; run?: Run } | null>(
  null,
);

export function useDraft<T>(key: string, initial: T | (() => T)) {
  const context = useContext(SessionContext)!;
  const { run, state } = context;
  const pair = useState<T>(() =>
    run && Object.hasOwn(run.fields, key)
      ? (run.fields[key] as T)
      : typeof initial === "function"
        ? (initial as () => T)()
        : initial,
  );
  const [value] = pair;
  useLayoutEffect(() => {
    if (!run) return;
    run.fields[key] = value;
    schedule(state, run);
  }, [run, key, value]);
  return pair;
}
