import type { Card, Library } from "../data";
import type { BuiltUnit } from "../data/curriculum/builder";
import type { State } from "../db/storage";
import { queue } from "./srs";
import { scopeDecksForLevel, scopeLessonsForLevel } from "./scope";
import type { Destination } from "./session";
import {
  masteryTarget,
  type GrammarLibrary,
} from "../modules/grammar/model";
import {
  readingDeck,
  type StoryLibrary,
} from "../modules/reading/model";

export type Tempo = 3 | 6 | 12;

export type PlaylistStageSummary = {
  kind: "warmup" | "step" | "recap";
  label: string;
  detail: string;
  adaptedSilent?: boolean;
};

export type DailyPlaylist = {
  tempo: Tempo;
  unitTitle: string;
  items: Destination[];
  summaries: PlaylistStageSummary[];
};

const tempoLimits: Record<
  Tempo,
  { dueCards: number; mistakes: number; unitSteps: number; recapCards: number }
> = {
  3: { dueCards: 4, mistakes: 2, unitSteps: 1, recapCards: 3 },
  6: { dueCards: 8, mistakes: 3, unitSteps: 1, recapCards: 4 },
  12: { dueCards: 12, mistakes: 5, unitSteps: 2, recapCards: 6 },
};

export function readSavedTempo(): Tempo {
  try {
    const raw = Number(localStorage.getItem("metro/tempo"));
    if (raw === 3 || raw === 6 || raw === 12) return raw;
  } catch {}
  return 6;
}

export function saveTempo(tempo: Tempo) {
  try {
    localStorage.setItem("metro/tempo", String(tempo));
  } catch {}
}

/**
 * When Silent Metro Mode is enabled, automatically substitute an audio-only
 * listening step (or Kana audio-matching step) with a silent reading/matching
 * equivalent that preserves the exact curriculum step ID.
 */
export function adaptStepForSilentMode(
  step: Destination,
  unit: BuiltUnit | undefined,
  state: State,
  library: Library,
  stories: StoryLibrary,
  tempo: Tempo,
): Destination {
  if (!state.audio.silent) return step;

  if (step.path === "/listening") {
    const { lang } = state;
    const wordIds = step.listening?.wordIds ?? [];
    const storyIds = step.listening?.storyIds ?? [];
    const allCards = library[lang].flatMap((d) => d.cards);
    const matchingCards = (
      wordIds.length
        ? allCards.filter((c) => wordIds.includes(c.id) && c.meaning)
        : (unit?.cards.filter((c) => c.meaning) ?? [])
    ).slice(0, tempo === 3 ? 5 : 8);

    // Prefer an unread story from the same unit if available, otherwise silent card matching.
    const unitStory = stories[lang].find(
      (s) => storyIds.includes(s.id) && !state.reading.stories[s.id]?.completed,
    );
    if (unitStory && matchingCards.length < 4) {
      return {
        path: "/reading",
        story: unitStory.id,
        step: step.step,
        title: "Sessiz Okuma · " + unitStory.titleTr,
        silentSubstitute: true,
      };
    }
    if (matchingCards.length > 0) {
      return {
        path: "/cards",
        step: step.step,
        title:
          lang === "en"
            ? "Sessiz Cloze & Eşleştirme · " + (unit?.title ?? "Bağlam")
            : "Sessiz Okuma-Eşleştirme · " + (unit?.title ?? "Bağlam"),
        round: {
          name:
            lang === "en"
              ? "Sessiz Cloze & Eşleştirme"
              : "Sessiz Okuma-Eşleştirme",
          cards: matchingCards,
          forceCloze: lang === "en",
        },
        silentSubstitute: true,
      };
    }
    const fallbackStory = stories[lang].find((s) => storyIds.includes(s.id));
    if (fallbackStory) {
      return {
        path: "/reading",
        story: fallbackStory.id,
        step: step.step,
        title: "Sessiz Okuma · " + fallbackStory.titleTr,
        silentSubstitute: true,
      };
    }
  }

  if (
    step.path === "/kana" &&
    (step.mode === "Ses-Harf Eşleştirme" || step.mode === "Ses-Harf Refleksi")
  ) {
    return {
      ...step,
      mode: "Akıllı Kana Tekrarı",
      title: "Sessiz Kana Eşleştirme",
      silentSubstitute: true,
    };
  }

  return step;
}

export function buildDailyPlaylist({
  state,
  activeLevel,
  path,
  library,
  grammar,
  stories,
  tempo,
  now,
}: {
  state: State;
  activeLevel: string;
  path: BuiltUnit[];
  library: Library;
  grammar: GrammarLibrary;
  stories: StoryLibrary;
  tempo: Tempo;
  now: number;
}): DailyPlaylist | undefined {
  const allSteps = path.flatMap((u) => u.steps);
  if (!allSteps.length) return undefined;

  const { lang, progress, completed } = state;
  const limits = tempoLimits[tempo];
  const personal = readingDeck(state.reading, lang);
  const allDecks = personal.cards.length
    ? [...library[lang], personal]
    : library[lang];
  const scopedDecks = scopeDecksForLevel(lang, activeLevel, allDecks, state, {
    includeKana: activeLevel === "Kana",
    preferActive: true,
  });
  const scopedCards = scopedDecks.flatMap((d) => d.cards);
  const allLangCards = allDecks.flatMap((d) => d.cards);

  // 1. Warmup: due SRS cards (prefer scoped level first, then any due in lang) + grammar mistakes.
  const dueScoped = queue(
    scopedCards.filter((c) => progress[c.id]?.due <= now),
    progress,
    now,
  );
  const dueSeen = new Set(dueScoped.map((c) => c.id));
  const dueExtra = queue(
    allLangCards.filter(
      (c) => !dueSeen.has(c.id) && progress[c.id]?.due <= now,
    ),
    progress,
    now,
  );
  const warmupCards = [...dueScoped, ...dueExtra].slice(0, limits.dueCards);

  const scopedLessons = scopeLessonsForLevel(lang, activeLevel, grammar[lang]);
  const scopedLessonIds = new Set(scopedLessons.map((l) => l.id));
  const orderedLessons = [
    ...scopedLessons,
    ...grammar[lang].filter((l) => !scopedLessonIds.has(l.id)),
  ];
  const mistakeTurns = orderedLessons
    .flatMap((lesson) =>
      lesson.exercises
        .filter((e) => state.grammar.mistakes[e.id]?.streak < masteryTarget)
        .map((exercise) => ({ lesson, exercise })),
    )
    .slice(0, limits.mistakes);

  const items: Destination[] = [];
  const summaries: PlaylistStageSummary[] = [];

  if (warmupCards.length > 0 || mistakeTurns.length > 0) {
    const parts: string[] = [];
    if (warmupCards.length > 0) {
      parts.push(`${warmupCards.length} kart`);
      items.push({
        path: "/cards",
        title: "Isınma Tekrarı",
        round: { name: "Isınma Tekrarı", cards: warmupCards },
      });
    }
    if (mistakeTurns.length > 0) {
      parts.push(`${mistakeTurns.length} dil bilgisi hatası`);
      items.push({
        path: "/grammar",
        title: "Hata Tekrarı",
        grammar: {
          kind: "review",
          title: "Isınma · Dil Bilgisi Hataları",
          turns: mistakeTurns,
        },
      });
    }
    summaries.push({
      kind: "warmup",
      label: "Isınma Tekrarı",
      detail: parts.join(" + "),
    });
  }

  // 2. Next active unit step(s)
  const incompleteSteps = allSteps.filter((s) => !completed[s.step!]);
  const chosenRawSteps = (
    incompleteSteps.length ? incompleteSteps : [allSteps[0]]
  ).slice(0, limits.unitSteps);

  const unitForStep = (step: Destination) =>
    path.find((u) => u.steps.some((s) => s.step === step.step));

  const primaryUnit = unitForStep(chosenRawSteps[0]) ?? path[0];
  let anySilentSub = false;
  const stepLabels: string[] = [];

  for (const rawStep of chosenRawSteps) {
    const unit = unitForStep(rawStep);
    const adapted = adaptStepForSilentMode(
      rawStep,
      unit,
      state,
      library,
      stories,
      tempo,
    );
    if (adapted.silentSubstitute) anySilentSub = true;
    items.push(adapted);
    stepLabels.push(adapted.title);
  }

  summaries.push({
    kind: "step",
    label: "Günün Yeni Adımı",
    detail: stepLabels.join(" → "),
    adaptedSilent: anySilentSub,
  });

  // 3. Quick Lock-in Recap (cards from active unit / hard cards / scoped cards)
  const recapCandidates: Card[] = [];
  const added = new Set<string>();
  const pushUnique = (list: Card[]) => {
    for (const card of list) {
      if (!added.has(card.id)) {
        added.add(card.id);
        recapCandidates.push(card);
      }
    }
  };
  // Prioritize hard cards (reps === 0), then current unit's vocabulary, then scoped deck cards
  pushUnique(scopedCards.filter((c) => progress[c.id]?.reps === 0));
  pushUnique(primaryUnit?.cards ?? []);
  pushUnique(scopedCards);

  const recapCards = recapCandidates.slice(0, limits.recapCards);
  if (recapCards.length > 0) {
    items.push({
      path: "/cards",
      title: "Hızlı Pekiştirme",
      round: {
        name: "Hızlı Pekiştirme",
        cards: recapCards,
      },
      recap: true,
    });
    summaries.push({
      kind: "recap",
      label: "Hızlı Pekiştirme",
      detail: `${recapCards.length} kart hızlı kontrol`,
    });
  }

  return {
    tempo,
    unitTitle: primaryUnit?.title ?? activeLevel,
    items,
    summaries,
  };
}
