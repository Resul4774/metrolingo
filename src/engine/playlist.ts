import type { Library } from "../data";
import type { BuiltUnit } from "../data/curriculum/builder";
import type { State } from "../db/storage";
import type { Destination } from "./session";
import type { StoryLibrary } from "../modules/reading/model";

export type Tempo = 3 | 6 | 12;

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
