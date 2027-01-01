import type { Lang } from "./index";

declare const __CATALOG__: {
  cards: string[];
  characters: string[];
  lessons: [string, number][];
  exercises: string[];
  stories: [string, number][];
};

export const catalog = __CATALOG__;

export const catalogCardSet = new Set(catalog.cards);
export const catalogExerciseSet = new Set(catalog.exercises);
export const catalogCharacterSet = new Set(catalog.characters);

export function isCardForLang(cardId: string, lang: Lang): boolean {
  if (cardId.startsWith("[")) {
    return cardId.includes(`"${lang}"`);
  }
  const deck = cardId.split("/")[0];
  const isJpDeck =
    deck === "hiragana" ||
    deck === "katakana" ||
    /^n[1-5](?:_|$)/.test(deck);
  return lang === "jp" ? isJpDeck : !isJpDeck;
}

export function catalogCardIds(lang: Lang): string[] {
  return catalog.cards.filter((id) => isCardForLang(id, lang));
}

export function catalogLessonIds(lang: Lang): string[] {
  const prefix = `${lang}/`;
  return catalog.lessons
    .map(([id]) => id)
    .filter((id) => id.startsWith(prefix));
}

export function catalogStoryIds(lang: Lang): string[] {
  const prefix = `${lang}/`;
  return catalog.stories
    .map(([id]) => id)
    .filter((id) => id.startsWith(prefix));
}
