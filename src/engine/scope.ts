import type { Card, Deck, Lang } from "../data";
import { levels } from "../data/curriculum/builder";
import type { State } from "../db/storage";
import type { Lesson } from "../modules/grammar/model";
import { readingDeckId, type Story } from "../modules/reading/model";

const A1_LESSONS = new Set([
  "en/to-be",
  "en/present-simple",
  "en/prepositions",
  "en/questions",
  "en/there-is-are",
  "en/can-could",
  "en/present-continuous",
  "en/some-any",
  "en/how-much-many",
  "en/counting-frequency",
]);

const A2_LESSONS = new Set([
  "en/past-simple",
  "en/comparatives",
  "en/future",
  "en/obligation",
  "en/present-perfect",
  "en/polite-requests",
]);

// Exact A1 card slices from A1.ts so A1 learners never get A2-only cards in scoped tours/listening.
const A1_DECK_SLICES: Record<string, [number, number][]> = {
  daily: [[0, 50]],
  travel: [
    [0, 10],
    [20, 30],
  ],
  shopping: [[0, 20]],
  time: [[0, 20]],
  feelings: [[0, 20]],
};

export function deckGroupLabel(lang: Lang, deckId: string): string {
  if (deckId === readingDeckId) return "Kayıtlı";
  if (lang === "en") {
    if (deckId.startsWith("b1_")) return "B1";
    if (deckId.startsWith("b2_")) return "B2";
    if (deckId.startsWith("c1_")) return "C1";
    return "A1–A2";
  }
  if (deckId === "hiragana" || deckId === "katakana") return "Kana";
  if (deckId.startsWith("n5")) return "N5";
  if (deckId.startsWith("n4")) return "N4";
  if (deckId.startsWith("n3")) return "N3";
  if (deckId.startsWith("n2")) return "N2";
  if (deckId.startsWith("n1")) return "N1";
  return "N5";
}

export function deckFilterOptions(lang: Lang): string[] {
  return lang === "en"
    ? ["Tümü", "A1–A2", "B1", "B2", "C1"]
    : ["Tümü", "Kana", "N5", "N4", "N3", "N2", "N1"];
}

export function lessonLevel(lang: Lang, lessonId: string): string {
  if (lang === "en") {
    if (A1_LESSONS.has(lessonId)) return "A1";
    if (A2_LESSONS.has(lessonId)) return "A2";
    if (lessonId.startsWith("en/b2-")) return "B2";
    if (lessonId.startsWith("en/c1-")) return "C1";
    return "B1";
  }
  if (lessonId.startsWith("jp/n4-")) return "N4";
  if (lessonId.startsWith("jp/n3-")) return "N3";
  if (lessonId.startsWith("jp/n2-")) return "N2";
  if (lessonId.startsWith("jp/n1-")) return "N1";
  return "N5";
}

export function deckLevel(lang: Lang, deckId: string): string {
  if (deckId === readingDeckId) return "saved";
  if (lang === "en") {
    if (deckId.startsWith("b1_")) return "B1";
    if (deckId.startsWith("b2_")) return "B2";
    if (deckId.startsWith("c1_")) return "C1";
    if (deckId === "work" || deckId === "a2_expansion") return "A2";
    return "A1";
  }
  if (deckId === "hiragana" || deckId === "katakana") return "Kana";
  if (deckId.startsWith("n5")) return "N5";
  if (deckId.startsWith("n4")) return "N4";
  if (deckId.startsWith("n3")) return "N3";
  if (deckId.startsWith("n2")) return "N2";
  if (deckId.startsWith("n1")) return "N1";
  return "N5";
}

function levelIndex(lang: Lang, level: string) {
  const idx = levels[lang].indexOf(level);
  return idx === -1 ? 0 : idx;
}

/**
 * Allowed levels for content that requires vocabulary/grammar/listening
 * (for Japanese "Kana", listening and grammar start at "N5").
 */
export function allowedContentLevels(
  lang: Lang,
  activeLevel: string,
  includeKana = false,
): Set<string> {
  const order = levels[lang];
  const effective =
    lang === "jp" && activeLevel === "Kana" && !includeKana
      ? "N5"
      : activeLevel;
  const maxIdx = levelIndex(lang, effective);
  const result = new Set<string>();
  for (let i = 0; i <= maxIdx; i++) {
    if (!includeKana && order[i] === "Kana") continue;
    result.add(order[i]);
  }
  return result;
}

export function effectiveScopeLabel(
  lang: Lang,
  activeLevel: string,
  includeKana = false,
): string {
  if (lang === "jp" && activeLevel === "Kana" && !includeKana) return "N5";
  return activeLevel;
}

/**
 * Scope decks to the active level (and completed/studied lower levels) so
 * A1/N5 learners never receive B1/B2/C1 or N4/N3/N2/N1 items by default.
 */
export function scopeDecksForLevel(
  lang: Lang,
  activeLevel: string,
  decks: Deck[],
  state: State,
  options: { includeKana?: boolean; preferActive?: boolean } = {},
): Deck[] {
  const { includeKana = true, preferActive = false } = options;
  const allowed = allowedContentLevels(lang, activeLevel, includeKana);
  const effective = effectiveScopeLabel(lang, activeLevel, includeKana);
  const result: Deck[] = [];

  for (const deck of decks) {
    if (deck.id === readingDeckId) {
      if (deck.cards.length) result.push(deck);
      continue;
    }
    if (lang === "en" && activeLevel === "A1" && deck.id !== "a1_expansion") {
      const slices = A1_DECK_SLICES[deck.id];
      if (!slices) {
        // Include only cards explicitly already studied by the user if any
        const studied = deck.cards.filter((c) => Boolean(state.progress[c.id]));
        if (studied.length) result.push({ ...deck, cards: studied });
        continue;
      }
      const a1Cards: Card[] = slices.flatMap(([start, end]) =>
        deck.cards.slice(start, end),
      );
      const seen = new Set(a1Cards.map((c) => c.id));
      for (const c of deck.cards) {
        if (!seen.has(c.id) && state.progress[c.id]) a1Cards.push(c);
      }
      if (a1Cards.length) result.push({ ...deck, cards: a1Cards });
      continue;
    }
    const lvl = deckLevel(lang, deck.id);
    if (allowed.has(lvl)) {
      result.push(deck);
    }
  }

  if (preferActive) {
    result.sort((a, b) => {
      const aActive = Number(deckLevel(lang, a.id) === effective);
      const bActive = Number(deckLevel(lang, b.id) === effective);
      return bActive - aActive;
    });
  }

  return result;
}

export function scopeLessonsForLevel(
  lang: Lang,
  activeLevel: string,
  lessons: Lesson[],
): Lesson[] {
  const allowed = allowedContentLevels(lang, activeLevel, false);
  const effective = effectiveScopeLabel(lang, activeLevel, false);
  const activeOnly = lessons.filter(
    (lesson) => lessonLevel(lang, lesson.id) === effective,
  );
  if (activeOnly.length >= 4) return activeOnly;
  return lessons.filter((lesson) => allowed.has(lessonLevel(lang, lesson.id)));
}

export function scopeStoriesForLevel(
  lang: Lang,
  activeLevel: string,
  stories: Story[],
): Story[] {
  const allowed = allowedContentLevels(lang, activeLevel, false);
  const effective = effectiveScopeLabel(lang, activeLevel, false);
  const activeOnly = stories.filter((story) => story.level === effective);
  if (activeOnly.length > 0) return activeOnly;
  return stories.filter((story) => allowed.has(story.level));
}

export function groupDecksByLevel(
  lang: Lang,
  decks: Deck[],
): { level: string; decks: Deck[] }[] {
  const order =
    lang === "en"
      ? ["A1–A2", "B1", "B2", "C1", "Kayıtlı"]
      : ["Kana", "N5", "N4", "N3", "N2", "N1", "Kayıtlı"];
  const map = new Map<string, Deck[]>();
  for (const deck of decks) {
    const group = deckGroupLabel(lang, deck.id);
    const list = map.get(group) ?? [];
    list.push(deck);
    map.set(group, list);
  }
  return order.flatMap((level) => {
    const groupDecks = map.get(level);
    return groupDecks?.length ? [{ level, decks: groupDecks }] : [];
  });
}
