import type { Card, Deck, Lang, Library, Sound } from "..";
import { isJapaneseLevel, japaneseLevels } from "..";
import type { GrammarLibrary, Lesson } from "../../modules/grammar/model";
import {
  sentenceReading,
  sentenceRomaji,
  sentenceText,
  type Story,
  type StoryLibrary,
} from "../../modules/reading/model";
import type { Destination } from "../../engine/session";
import type {
  UnitTestItem,
  UnitTestRound,
} from "../../modules/unit-test/UnitTest";

export type CardRange = {
  deck?: string;
  first?: number;
  end?: number;
};

export type Unit = CardRange & {
  title: string;
  modes?: string[];
  extraCards?: CardRange[];
  lessons?: string[];
  stories?: string[];
  drawing?: string;
};

export type BuiltUnit = Unit & {
  steps: Destination[];
  cards: Card[];
};

const registry = import.meta.glob<Unit[]>("./*.ts", { import: "default" });

export const levels: Record<Lang, readonly string[]> = {
  en: ["A1", "A2", "B1", "B2", "C1"],
  jp: ["Kana", ...japaneseLevels],
};

export const levelDescriptions: Record<string, string> = {
  A1: "Başlangıç · Günlük temel kalıplar",
  A2: "Temel · İş, seyahat ve geçmiş zaman",
  B1: "Orta · Öbek fiiller ve akıcı ifade",
  B2: "Üst-Orta · Tartışma ve liderlik",
  C1: "İleri · Kurumsal iletişim ve nüans",
  Kana: "Alfabe · Hiragana, Katakana ve sesler",
  N5: "Başlangıç · Temel Japonca",
  N4: "Temel · Günlük konuşma ve çekimler",
  N3: "Orta · Bileşik fiiller ve ince anlamlar",
  N2: "Üst-Orta · İş, haber ve resmî dil",
  N1: "İleri · Yönetim ve edebî anlatım",
};

export function readSavedLevel(lang: Lang): string {
  const options = levels[lang];
  try {
    return (
      options.find((l) => l === localStorage.getItem("level/" + lang)) ??
      options[0]
    );
  } catch {
    return options[0];
  }
}

export function saveLevel(lang: Lang, level: string) {
  try {
    localStorage.setItem("level/" + lang, level);
  } catch {}
}

export function loadCurriculumUnits(level: string): Promise<Unit[]> {
  const loader = registry["./" + level + ".ts"];
  if (!loader) return Promise.resolve([]);
  return loader();
}

export function buildLevelPath({
  lang,
  active,
  units,
  library,
  grammar,
  stories,
  sounds,
  legacyN5,
}: {
  lang: Lang;
  active: string;
  units: Unit[];
  library: Library;
  grammar: GrammarLibrary;
  stories: StoryLibrary;
  sounds: Sound[];
  legacyN5?: Deck;
}): BuiltUnit[] {
  const japaneseLevel = isJapaneseLevel(active) ? active : undefined;
  return units.map((unit, i) => {
    const steps: Destination[] = [];
    const prefix = lang + "/" + active + "/" + i + "/";
    function add(d: Destination, id: string) {
      steps.push({ ...d, step: prefix + id });
    }
    const cardGroups = [unit, ...(unit.extraCards ?? [])].map(
      ({ deck, first, end }, index) => {
        const source =
          deck === "n5" ? legacyN5 : library[lang].find((d) => d.id === deck);
        return {
          index,
          name: source?.name,
          cards: source?.cards.slice(first, end) ?? [],
        };
      },
    );
    const unitCards = cardGroups.flatMap(({ cards }) => cards);
    for (const { index, name, cards } of cardGroups) {
      if (!cards.length) continue;
      add(
        {
          path: "/cards",
          title: `Kelime · ${name} · ${cards.length} kart`,
          round: { name: unit.title, cards },
        },
        index === 0 ? "cards" : `cards-${index + 1}`,
      );
    }
    const lessons = (unit.lessons ?? []).flatMap((id) =>
      grammar[lang].filter((lesson) => lesson.id === `${lang}/${id}`),
    );
    const turns = lessons.flatMap((lesson) => {
      const lessonTurns = lesson.exercises.map((exercise) => ({
        lesson,
        exercise,
      }));
      add(
        {
          title: "Dil bilgisi · " + lesson.title,
          path: "/grammar",
          grammar: { kind: "lesson", title: lesson.title, turns: lessonTurns },
        },
        lesson.id,
      );
      return lessonTurns;
    });
    const unitStories = stories[lang].filter((s) =>
      unit.stories?.includes(s.id.split("/")[1]),
    );
    for (const story of unitStories)
      add(
        {
          title: "Mini hikâye · " + story.titleTr,
          path: "/reading",
          story: story.id,
        },
        story.id,
      );
    const wordIds = unitCards.map(({ id }) => id);
    if (unit.drawing && japaneseLevel)
      add(
        {
          title: "Çizim · " + unit.drawing,
          path: "/writing",
          mode: japaneseLevel,
          character: unit.drawing,
        },
        "draw",
      );
    if (!unit.modes && (wordIds.length || unitStories.length))
      add(
        {
          title: "Dinleme · 5 soru",
          path: "/listening",
          mode: "start",
          listening: { wordIds, storyIds: unitStories.map(({ id }) => id) },
        },
        "listen",
      );
    unit.modes?.forEach((mode, n) => {
      if (
        ["Hiragana", "Katakana"].includes(mode) &&
        !library.jp.some((d) => d.name === mode)
      )
        return;
      if (
        [
          "Dakuten",
          "Handakuten",
          "Birleşik Sesler",
          "Gerçek Kelime Okuma",
        ].includes(mode) &&
        !sounds.length
      )
        return;
      if (
        !library.jp.some((d) => d.id === "hiragana" || d.id === "katakana") &&
        (i === 0 || n >= 4)
      )
        return;
      add(
        { path: mode === "Çizim" ? "/writing" : "/kana", mode, title: mode },
        String(n),
      );
    });
    if (turns.length) {
      const unitTest = buildUnitTestRound({
        lang,
        unitTitle: unit.title,
        unitCards,
        library,
        lessons,
        unitStories,
      });
      if (unitTest.items.length > 0) {
        add(
          {
            title: "Ünite Testi",
            path: "/unit-test",
            unitTest,
          },
          "test",
        );
      } else {
        add(
          {
            title: "Ünite Testi",
            path: "/grammar",
            grammar: {
              title: "Ünite Testi · " + unit.title,
              kind: "mix",
              turns: turns.filter(
                (_, j) => j % 2 === i % 2 || turns.length === 4,
              ),
            },
          },
          "test",
        );
      }
    }
    return { ...unit, steps, cards: unitCards };
  });
}

function rotateOptions(
  correct: string,
  distractors: string[],
  seed: number,
): { options: string[]; answer: number } {
  const unique = [correct, ...distractors.filter((d) => d !== correct)].slice(
    0,
    4,
  );
  const shift = seed % unique.length;
  const options = unique.map((_, idx) => unique[(idx + shift) % unique.length]);
  return { options, answer: options.indexOf(correct) };
}

export function buildUnitTestRound({
  lang,
  unitTitle,
  unitCards,
  library,
  lessons,
  unitStories,
}: {
  lang: Lang;
  unitTitle: string;
  unitCards: Card[];
  library: Library;
  lessons: Lesson[];
  unitStories: Story[];
}): UnitTestRound {
  const vocabPool = unitCards.filter((c) => Boolean(c.meaning?.trim()));
  const fallbackPool = library[lang].flatMap((d) =>
    d.cards.filter((c) => Boolean(c.meaning?.trim())),
  );

  const pickDistractors = (excludeId: string, correctMeaning: string) => {
    const seen = new Set<string>([correctMeaning]);
    const out: string[] = [];
    for (const candidate of [...vocabPool, ...fallbackPool]) {
      if (candidate.id === excludeId || !candidate.meaning) continue;
      if (seen.has(candidate.meaning)) continue;
      seen.add(candidate.meaning);
      out.push(candidate.meaning);
      if (out.length === 3) break;
    }
    return out;
  };

  // 1. Vocabulary (up to 3 items from this unit)
  const vocabStep = Math.max(1, Math.floor(vocabPool.length / 3));
  const selectedVocab: Card[] = [];
  for (let idx = 0; idx < vocabPool.length && selectedVocab.length < 3; idx += vocabStep) {
    selectedVocab.push(vocabPool[idx]);
  }
  const vocabItems: UnitTestItem[] = selectedVocab.map((card, idx) => {
    const { options, answer } = rotateOptions(
      card.meaning!,
      pickDistractors(card.id, card.meaning!),
      idx + 1,
    );
    return {
      kind: "vocab",
      id: `ut-vocab-${card.id}`,
      front: card.front,
      furigana: card.furigana,
      romaji: card.romaji,
      meaning: card.meaning!,
      example: card.example,
      exampleKana: card.exampleKana,
      exampleRomaji: card.exampleRomaji,
      translation: card.translation,
      options,
      answer,
    };
  });

  // 2. Grammar (up to 3 fill items spread across the unit's lessons)
  const grammarItems: UnitTestItem[] = [];
  for (let pass = 0; pass < 2 && grammarItems.length < 3; pass++) {
    for (const lesson of lessons) {
      if (grammarItems.length >= 3) break;
      const fills = lesson.exercises.filter((e) => e.type === "fill");
      const ex = fills[pass];
      if (!ex || ex.type !== "fill") continue;
      grammarItems.push({
        kind: "grammar",
        id: `ut-grammar-${ex.id}`,
        lessonTitle: lesson.title,
        prompt: ex.prompt,
        sentence: ex.sentence,
        options: ex.options,
        answer: ex.answer,
        feedback: ex.feedback,
      });
    }
  }

  // 3. Reading (up to 2 comprehension items from this unit's stories)
  const readingItems: UnitTestItem[] = [];
  for (const story of unitStories) {
    if (readingItems.length >= 2) break;
    const q = story.questions[0];
    const evidenceSentence = q && story.sentences[q.evidence - 1];
    if (!q || !evidenceSentence) continue;
    readingItems.push({
      kind: "reading",
      id: `ut-reading-${story.id}-0`,
      storyTitle: story.titleTr,
      evidence: {
        text: sentenceText(evidenceSentence, lang),
        furigana: lang === "jp" ? sentenceReading(evidenceSentence) : undefined,
        romaji: lang === "jp" ? sentenceRomaji(evidenceSentence) : undefined,
      },
      promptTr: q.promptTr,
      options: q.optionsTr,
      answer: q.answer,
      feedbackTr: q.feedbackTr,
    });
  }

  // 4. Listening (up to 2 items from distinct cards/stories in this unit)
  const listeningItems: UnitTestItem[] = [];
  const usedVocabIds = new Set(selectedVocab.map((c) => c.id));
  const listeningCandidates = vocabPool.filter((c) => !usedVocabIds.has(c.id));
  for (let i = 0; i < listeningCandidates.length && listeningItems.length < 1; i++) {
    const card = listeningCandidates[i];
    const { options, answer } = rotateOptions(
      card.meaning!,
      pickDistractors(card.id, card.meaning!),
      i + 2,
    );
    listeningItems.push({
      kind: "listening",
      id: `ut-listen-card-${card.id}`,
      promptText: card.front,
      furigana: card.furigana,
      romaji: card.romaji,
      translation: card.meaning!,
      options,
      answer,
    });
  }
  const sentenceSource = unitStories[unitStories.length - 1] ?? unitStories[0];
  if (sentenceSource && listeningItems.length < 2) {
    const sentence =
      sentenceSource.sentences[Math.min(1, sentenceSource.sentences.length - 1)];
    if (sentence) {
      const otherTranslations = unitStories
        .flatMap((s) => s.sentences.map((st) => st.translationTr))
        .filter((tr) => tr !== sentence.translationTr);
      const uniqueOthers = [...new Set(otherTranslations)].slice(0, 3);
      if (uniqueOthers.length === 3) {
        const { options, answer } = rotateOptions(
          sentence.translationTr,
          uniqueOthers,
          3,
        );
        listeningItems.push({
          kind: "listening",
          id: `ut-listen-story-${sentenceSource.id}`,
          promptText: sentenceText(sentence, lang),
          furigana: lang === "jp" ? sentenceReading(sentence) : undefined,
          romaji: lang === "jp" ? sentenceRomaji(sentence) : undefined,
          translation: sentence.translationTr,
          options,
          answer,
        });
      }
    }
  }

  // Interleave categories deterministically: Vocab -> Grammar -> Reading -> Listening -> ...
  const buckets = [vocabItems, grammarItems, readingItems, listeningItems];
  const items: UnitTestItem[] = [];
  const maxLen = Math.max(0, ...buckets.map((b) => b.length));
  for (let round = 0; round < maxLen; round++) {
    for (const bucket of buckets) {
      if (bucket[round]) items.push(bucket[round]);
    }
  }

  return {
    title: "Ünite Testi · " + unitTitle,
    unitTitle,
    items,
  };
}
