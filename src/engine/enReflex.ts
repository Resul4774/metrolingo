import type { ContrastDrillItem } from "../data";
import type { ReflexCategory, ReflexQuestion } from "./jpConjugate";

const EN_LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;

export const EN_CATEGORY_LABELS: Record<string, string> = {
  all: "Karma",
  articles: "a / an / the / Ø",
  tense: "Past vs Perfect",
  "make-do": "make / do",
  "since-for": "since / for",
  prepositions: "in / on / at",
};

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildEnglishReflexQuestions(
  items: ContrastDrillItem[],
  activeLevel: string,
  focus: ReflexCategory,
  allLevels: boolean,
  limit = 10,
): ReflexQuestion[] {
  const maxIdx = Math.max(
    0,
    EN_LEVELS.indexOf(activeLevel as (typeof EN_LEVELS)[number]),
  );
  const allowedLevels = allLevels
    ? new Set<string>(EN_LEVELS)
    : new Set<string>(EN_LEVELS.slice(0, maxIdx + 1));

  let filtered = items.filter((it) => allowedLevels.has(it.level));
  if (focus !== "all") {
    filtered = filtered.filter((it) => it.category === focus);
  }

  return shuffle(filtered)
    .slice(0, limit)
    .map((it) => {
      const correctText = it.options[it.answer];
      const spokenReplacement = correctText.startsWith("Ø")
        ? ""
        : correctText.replace(/\s*\/\s*/g, " ");
      const audioText = it.sentence
        .replace(/___+/g, spokenReplacement)
        .replace(/\s{2,}/g, " ")
        .trim();
      return {
        id: it.id,
        level: it.level,
        category: it.category,
        badge: EN_CATEGORY_LABELS[it.category] ?? it.category,
        promptTr: it.promptTr,
        sentence: { text: it.sentence },
        options: it.options.map((text) => ({ text })),
        answer: it.answer,
        tipTr: it.tipTr,
        audioText,
      };
    });
}
