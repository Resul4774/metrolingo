import { openDB } from "idb";
import type { Card, Lang } from "../data";
import type {
  DailyActivity,
  ListeningResult,
  WritingResult,
} from "../engine/activity";
import type { Progress } from "../engine/srs";
import { day } from "../engine/srs";
import { defaultAudio, type AudioSettings } from "../engine/tts";
import { masteryTarget, type GrammarProgress } from "../modules/grammar/model";
import {
  emptyReading,
  vocabularyId,
  type ReadingProgress,
} from "../modules/reading/model";

import { catalog, isCardForLang } from "../data/catalog";

const VALID_LEVELS: Record<Lang, readonly string[]> = {
  en: ["A1", "A2", "B1", "B2", "C1"],
  jp: ["Kana", "N5", "N4", "N3", "N2", "N1"],
};

type PhaseOneState = {
  version: 1;
  lang: Lang;
  light: boolean;
  romaji: boolean;
  furigana: boolean;
  progress: Progress;
  history: Record<Lang, Record<string, number>>;
};
type PhaseTwoState = Omit<PhaseOneState, "version"> & {
  version: 2;
  grammar: GrammarProgress;
};
type PhaseThreeState = Omit<PhaseTwoState, "version"> & {
  version: 3;
  reading: ReadingProgress;
};
type PhaseFourState = Omit<PhaseThreeState, "version"> & {
  version: 4;
  audio: AudioSettings;
  activity: DailyActivity;
  writing: Record<string, WritingResult>;
  listening: Record<Lang, ListeningResult>;
};
type PhaseFiveState = Omit<PhaseFourState, "version"> & {
  version: 5;
  completed: Record<string, true>;
  haptics?: boolean;
  sfx?: boolean;
  revision?: number;
  epoch?: number;
};
export type State = Omit<PhaseFourState, "version"> & {
  version: 6;
  completed: Record<string, true>;
  haptics: boolean;
  sfx: boolean;
  placement: Partial<Record<Lang, string>>;
  unlockedLevel: Partial<Record<Lang, string>>;
  revision: number;
  epoch: number;
};
export type Change = (
  update: State | ((current: State) => State),
  finish?: boolean,
  turn?: number,
) => Promise<boolean>;
type PhaseSixBackup = Omit<State, "revision" | "epoch" | "haptics" | "sfx"> & {
  haptics?: boolean;
  sfx?: boolean;
  revision?: number;
  epoch?: number;
};
type StoredState =
  | PhaseOneState
  | PhaseTwoState
  | PhaseThreeState
  | PhaseFourState
  | PhaseFiveState
  | PhaseSixBackup;

function phaseFour(history: DailyActivity) {
  return {
    audio: { ...defaultAudio },
    activity: { en: { ...history.en }, jp: { ...history.jp } },
    writing: {},
    listening: {
      en: { completed: 0, answered: 0, correct: 0 },
      jp: { completed: 0, answered: 0, correct: 0 },
    },
  };
}

function inferLegacyPlacement(
  state: Omit<State, "version" | "placement" | "unlockedLevel">,
): {
  placement: Partial<Record<Lang, string>>;
  unlockedLevel: Partial<Record<Lang, string>>;
} {
  const placement: Partial<Record<Lang, string>> = {};
  const unlockedLevel: Partial<Record<Lang, string>> = {};

  for (const lang of ["en", "jp"] as const) {
    const order = VALID_LEVELS[lang];
    const completedLevels = Object.keys(state.completed)
      .filter((k) => k.startsWith(lang + "/"))
      .map((k) => k.split("/")[1])
      .filter((lvl) => order.includes(lvl));

    const hasActivity =
      Object.keys(state.history[lang]).length > 0 ||
      Object.keys(state.activity[lang]).length > 0 ||
      state.listening[lang].completed > 0 ||
      Object.keys(state.reading.stories).some((id) =>
        id.startsWith(lang + "/"),
      ) ||
      Object.keys(state.reading.vocabulary[lang]).length > 0 ||
      Object.keys(state.grammar.lessons).some((id) =>
        id.startsWith(lang + "/"),
      ) ||
      Object.keys(state.progress).some((id) => isCardForLang(id, lang)) ||
      (lang === "jp" && Object.keys(state.writing).length > 0);

    if (completedLevels.length > 0) {
      const indices = completedLevels.map((l) => order.indexOf(l));
      const minIdx = Math.min(...indices);
      const maxIdx = Math.max(...indices);
      placement[lang] = order[minIdx];
      unlockedLevel[lang] = order[maxIdx];
    } else if (hasActivity) {
      placement[lang] = order[0];
      unlockedLevel[lang] = order[0];
    }
  }

  return { placement, unlockedLevel };
}

function sanitizePlacement(
  raw: Partial<Record<Lang, string>> | undefined,
): Partial<Record<Lang, string>> {
  const out: Partial<Record<Lang, string>> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const lang of ["en", "jp"] as const) {
    const value = raw[lang];
    if (typeof value === "string" && VALID_LEVELS[lang].includes(value)) {
      out[lang] = value;
    }
  }
  return out;
}

function migrate(state: StoredState): State {
  if (state.version === 6) {
    const placement = sanitizePlacement(state.placement);
    const unlockedLevel = sanitizePlacement(state.unlockedLevel);
    for (const lang of ["en", "jp"] as const) {
      if (placement[lang] && !unlockedLevel[lang]) {
        unlockedLevel[lang] = placement[lang];
      }
      if (placement[lang] && unlockedLevel[lang]) {
        const order = VALID_LEVELS[lang];
        if (
          order.indexOf(unlockedLevel[lang]!) < order.indexOf(placement[lang]!)
        ) {
          unlockedLevel[lang] = placement[lang];
        }
      }
    }
    return {
      ...state,
      version: 6,
      haptics: typeof state.haptics === "boolean" ? state.haptics : true,
      sfx: typeof state.sfx === "boolean" ? state.sfx : true,
      placement,
      unlockedLevel,
      revision: typeof state.revision === "number" ? state.revision : 0,
      epoch: typeof state.epoch === "number" ? state.epoch : 0,
    };
  }

  if (state.version === 5) {
    const base = {
      ...state,
      haptics: typeof state.haptics === "boolean" ? state.haptics : true,
      sfx: typeof state.sfx === "boolean" ? state.sfx : true,
      revision: typeof state.revision === "number" ? state.revision : 0,
      epoch: typeof state.epoch === "number" ? state.epoch : 0,
    };
    const { placement, unlockedLevel } = inferLegacyPlacement(base);
    return {
      ...base,
      version: 6,
      placement,
      unlockedLevel,
    };
  }

  const current =
    state.version === 4
      ? state
      : {
          ...state,
          grammar:
            state.version === 1 ? { lessons: {}, mistakes: {} } : state.grammar,
          reading: state.version === 3 ? state.reading : emptyReading(),
          ...phaseFour(state.history),
        };
  const progress = { ...current.progress };
  const reading = structuredClone(current.reading);
  for (const lang of ["en", "jp"] as const) {
    const cards = reading.vocabulary[lang];
    for (const [old, card] of Object.entries(cards)) {
      const id = vocabularyId(lang, card.front, card.furigana, card.meaning);
      if (id === old) continue;
      delete cards[old];
      cards[id] = { ...card, id };
      if (progress[old]) {
        progress[id] = progress[old];
        delete progress[old];
      }
    }
  }
  const base = {
    ...current,
    progress,
    reading,
    completed: {} as Record<string, true>,
    haptics: true,
    sfx: true,
    revision: 0,
    epoch: 0,
  };
  const { placement, unlockedLevel } = inferLegacyPlacement(base);
  return {
    ...base,
    version: 6,
    placement,
    unlockedLevel,
  };
}

const initial: State = {
  version: 6,
  completed: {},
  haptics: true,
  sfx: true,
  placement: {},
  unlockedLevel: {},
  revision: 0,
  epoch: 0,
  lang: "en",
  light: false,
  romaji: true,
  furigana: true,
  progress: {},
  history: { en: {}, jp: {} },
  grammar: { lessons: {}, mistakes: {} },
  reading: emptyReading(),
  ...phaseFour({ en: {}, jp: {} }),
};

const db = openDB("MetroLingo", 6, {
  upgrade(db, oldVersion, _newVersion, transaction) {
    if (oldVersion === 0) {
      db.createObjectStore("learning");
    } else {
      const store = transaction.objectStore("learning");
      void store
        .get("state")
        .then((state: StoredState | undefined) => {
          if (state) return store.put(migrate(state), "state");
        })
        .catch(() => {
          // A failed migration must leave the previous database intact.
          try {
            transaction.abort();
          } catch {
            /* Already aborted. */
          }
        });
    }
  },
  blocking(_current, _next, event) {
    (event.target as IDBDatabase).close();
  },
});

export async function read(): Promise<State> {
  const stored = (await (await db).get("learning", "state")) as
    StoredState | undefined;
  return stored ? migrate(stored) : initial;
}

export async function readLastBackupAt(): Promise<string | undefined> {
  return (await db).get("learning", "lastBackupAt");
}

export async function recordBackup(): Promise<string> {
  const lastBackupAt = new Date().toISOString();
  await (await db).put("learning", lastBackupAt, "lastBackupAt");
  return lastBackupAt;
}

const channel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("metro-learning")
    : null;

export function subscribe(sync: () => void) {
  channel?.addEventListener("message", sync);
  const changed = (e: StorageEvent) => {
    if (e.key === "metro-sync") sync();
  };
  window.addEventListener("storage", changed);
  sync();
  return () => {
    channel?.removeEventListener("message", sync);
    window.removeEventListener("storage", changed);
  };
}

export async function save(
  base: State,
  update: (current: State) => State,
  replace = false,
  receipt?: { run: string; turn: number; undo?: boolean },
) {
  const tx = (await db).transaction("learning", "readwrite");
  const stored = (await tx.store.get("state")) as StoredState | undefined;
  const current: State = stored ? migrate(stored) : initial;
  if (
    current.epoch !== base.epoch ||
    (replace && base.revision !== current.revision)
  )
    throw Error("Çalışman başka bir sekmede değişti. Yeniden dene.");
  // A replay after a reload or a second tab must never grade the same turn twice.
  const key = receipt && "turn/" + current.epoch + "/" + receipt.run;
  if (key && receipt) {
    const last = (await tx.store.get(key)) ?? -1;
    if (receipt.undo) {
      // Rewind only the most recent write. A concurrent edit invalidates undo.
      if (last !== receipt.turn || base.revision !== current.revision)
        throw Error("Çalışman başka bir sekmede değişti. Geri alınamadı.");
    } else if (last >= receipt.turn) return current;
  }
  const next = {
    ...update(current),
    revision: current.revision + 1,
    epoch: current.epoch + Number(replace),
  };
  if (key && receipt)
    await tx.store.put(receipt.turn - Number(!!receipt.undo), key);
  await tx.store.put(next, "state");
  await tx.done;
  if (channel) channel.postMessage(next.revision);
  else
    try {
      localStorage.setItem("metro-sync", String(next.revision));
    } catch {}
  return next;
}

export function backupFile({ revision, epoch, ...state }: State) {
  validateBackup(state);
  return new File(
    [JSON.stringify(state, null, 2)],
    `metrolingo-yedek-${day()}.json`,
    {
      type: "application/json",
    },
  );
}

export function download(file: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function object(v: unknown) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function natural(n: number, minimum = 0) {
  return Number.isSafeInteger(n) && n >= minimum;
}

function validateDailyActivity(activity: DailyActivity) {
  if (!object(activity)) throw Error();
  for (const lang of ["en", "jp"] as const) {
    if (!object(activity[lang])) throw Error();
    for (const [date, count] of Object.entries(activity[lang])) {
      const timestamp = Date.parse(date);
      if (
        !/^\d{4}-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(timestamp) ||
        new Date(timestamp).toISOString().slice(0, 10) !== date ||
        !natural(count, 1)
      )
        throw Error();
    }
  }
}

function validatePractice(
  state: State | PhaseFourState | PhaseFiveState | PhaseSixBackup,
) {
  const { audio, activity, writing, listening } = state;
  validateDailyActivity(activity);
  if (
    !object(audio) ||
    typeof audio.silent !== "boolean" ||
    typeof audio.autoplay !== "boolean" ||
    (audio.rate !== 0.75 && audio.rate !== 1) ||
    !object(writing) ||
    !object(listening)
  )
    throw Error();
  const characters = new Set(catalog.characters);
  for (const [character, result] of Object.entries(writing)) {
    if (
      !characters.has(character) ||
      !object(result) ||
      !natural(result.attempts, 1) ||
      typeof result.mastered !== "boolean"
    )
      throw Error();
  }
  for (const lang of ["en", "jp"] as const) {
    const result = listening[lang];
    if (
      !object(result) ||
      !natural(result.completed) ||
      !natural(result.answered) ||
      !natural(result.correct) ||
      result.correct > result.answered ||
      result.answered !== result.completed * 5
    )
      throw Error(
        "Dinleme (" +
          lang +
          ") sayıları tutarsız. Her turda 5 yanıt olmalı ve doğru sayısı yanıt sayısını aşmamalı.",
      );
    for (const [date, count] of Object.entries(state.history[lang])) {
      if ((activity[lang][date] ?? 0) < count) throw Error();
    }
  }
}

function savedVocabularyId(card: Card, lang: Lang) {
  // A kana-only token in an older story can have a reading now while keeping its schedule.
  if (lang === "jp" && card.furigana === card.front) {
    const legacy = vocabularyId(lang, card.front, undefined, card.meaning);
    if (card.id === legacy) return legacy;
  }
  return vocabularyId(lang, card.front, card.furigana, card.meaning);
}

function validSavedCard(id: string, card: Card, lang: Lang) {
  return (
    object(card) &&
    [card.front, card.meaning, card.hint, card.example, card.translation].every(
      (value) => typeof value === "string" && value.trim().length > 0,
    ) &&
    [card.furigana, card.romaji].every(
      (value) =>
        value === undefined ||
        (lang === "jp" && typeof value === "string" && value.trim().length > 0),
    ) &&
    ((card.exampleKana === undefined && card.exampleRomaji === undefined) ||
      (lang === "jp" &&
        typeof card.exampleKana === "string" &&
        card.exampleKana.trim().length > 0 &&
        typeof card.exampleRomaji === "string" &&
        card.exampleRomaji.trim().length > 0)) &&
    id === card.id &&
    (id === savedVocabularyId(card, lang) ||
      id === vocabularyId(lang, card.front, card.furigana))
  );
}

function validateReading(reading: ReadingProgress, ids: Set<string>) {
  if (
    !object(reading) ||
    !object(reading.stories) ||
    !object(reading.vocabulary)
  )
    throw Error();

  const questionCounts = new Map(catalog.stories);
  for (const [id, result] of Object.entries(reading.stories)) {
    const count = questionCounts.get(id);
    if (
      !count ||
      !object(result) ||
      result.completed !== true ||
      !natural(result.score) ||
      result.score > count
    )
      throw Error();
  }

  for (const lang of ["en", "jp"] as const) {
    if (!object(reading.vocabulary[lang])) throw Error();
    for (const [id, card] of Object.entries(reading.vocabulary[lang])) {
      if (!validSavedCard(id, card, lang)) throw Error();
      ids.add(id);
    }
  }
}

function validateGrammar(progress: GrammarProgress) {
  if (
    !object(progress) ||
    !object(progress.lessons) ||
    !object(progress.mistakes)
  )
    throw Error();
  const lessonIds = new Map(catalog.lessons),
    exerciseIds = new Set(catalog.exercises);
  for (const [id, entry] of Object.entries(progress.lessons)) {
    const size = lessonIds.get(id);
    if (
      !size ||
      !object(entry) ||
      !natural(entry.attempts, 1) ||
      !natural(entry.correct) ||
      !natural(entry.completions) ||
      entry.correct > entry.attempts ||
      entry.completions > Math.floor(entry.attempts / size)
    )
      throw Error();
  }
  for (const [id, entry] of Object.entries(progress.mistakes)) {
    if (
      !exerciseIds.has(id) ||
      !object(entry) ||
      !natural(entry.misses, 1) ||
      !natural(entry.streak) ||
      entry.streak > masteryTarget
    )
      throw Error();
  }
}

function validateLevelMap(map: unknown) {
  if (!object(map)) throw Error();
  for (const [k, v] of Object.entries(map as Record<string, unknown>)) {
    if (k !== "en" && k !== "jp") throw Error();
    if (typeof v !== "string" || !VALID_LEVELS[k].includes(v)) throw Error();
  }
}

function validateBackup(s: StoredState) {
  if (
    !object(s) ||
    (s.version !== 1 &&
      s.version !== 2 &&
      s.version !== 3 &&
      s.version !== 4 &&
      s.version !== 5 &&
      s.version !== 6) ||
    !["en", "jp"].includes(s.lang) ||
    [s.light, s.romaji, s.furigana].some((v) => typeof v !== "boolean") ||
    !object(s.progress) ||
    !object(s.history)
  )
    throw Error();
  const ids = new Set(catalog.cards);
  if (s.version !== 1) validateGrammar(s.grammar);
  if (s.version === 3 || s.version === 4 || s.version === 5 || s.version === 6)
    validateReading(s.reading, ids);
  for (const [id, p] of Object.entries(s.progress)) {
    if (
      !ids.has(id) ||
      !object(p) ||
      ![p.interval, p.reps, p.due].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) ||
      !Number.isFinite(p.ease) ||
      p.ease < 1.3 ||
      p.interval > 36500 ||
      p.due > 8640000000000000
    )
      throw Error();
  }
  validateDailyActivity(s.history);
  if (s.version === 4 || s.version === 5 || s.version === 6)
    validatePractice(s);
  if (s.version === 5 || s.version === 6) {
    if (
      !object(s.completed) ||
      (s.haptics !== undefined && typeof s.haptics !== "boolean") ||
      (s.sfx !== undefined && typeof s.sfx !== "boolean") ||
      Object.entries(s.completed).some(
        ([k, v]) => !/^(en|jp)\/[A-Za-z0-9/-]+$/.test(k) || v !== true,
      )
    )
      throw Error();
    for (const lang of ["en", "jp"] as const)
      for (const c of Object.values(s.reading.vocabulary[lang]))
        if (c.id !== savedVocabularyId(c, lang)) throw Error();
  }
  if (s.version === 6) {
    if (s.placement !== undefined) validateLevelMap(s.placement);
    if (s.unlockedLevel !== undefined) validateLevelMap(s.unlockedLevel);
  }
}

export async function restore(file: File) {
  const state: StoredState = JSON.parse(await file.text());
  validateBackup(state);
  return migrate(state);
}
