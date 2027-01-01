import type {
  Card,
  Deck,
  Lang,
  Library,
  Sound,
  WritingCharacter,
} from "..";
import { isJapaneseLevel, japaneseLevels } from "..";
import type { ReflexCategory } from "../../engine/jpConjugate";
import type { Destination } from "../../engine/session";
import type { GrammarLibrary, Lesson } from "../../modules/grammar/model";
import type { RoleplayScenario } from "../../modules/roleplay/model";
import {
  sentenceReading,
  sentenceRomaji,
  sentenceText,
  type Story,
  type StoryLibrary,
} from "../../modules/reading/model";
import type {
  UnitTestItem,
  UnitTestRound,
} from "../../modules/unit-test/UnitTest";
import { KANA_ROW_LESSONS, KANA_UNITS } from "./kanaRows";

export type CardRange = {
  deck?: string;
  first?: number;
  end?: number;
};

export type Unit = CardRange & {
  title: string;
  subtitle?: string;
  modes?: string[];
  extraCards?: CardRange[];
  expansionCards?: CardRange;
  lessons?: string[];
  stories?: string[];
  drawing?: string;
};

export type BuiltUnit = Unit & {
  steps: Destination[];
  cards: Card[];
};

const registry = import.meta.glob<Unit[]>(
  ["./A[12].ts", "./B[12].ts", "./C1.ts", "./N[1-5].ts", "./Kana.ts"],
  { import: "default" },
);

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
  Kana: "Alfabe · Satır satır Hiragana, Katakana ve ilk kelimeler",
  N5: "Başlangıç · Temel Japonca, edatlar ve ilk Kanjiler",
  N4: "Temel · Günlük konuşma, çekimler ve Kanjiler",
  N3: "Orta · Bileşik fiiller ve ince anlamlar",
  N2: "Üst-Orta · İş, haber ve resmî dil",
  N1: "İleri · Yönetim, haber ve ince anlatım",
};

const EN_CONTRAST_ROTATION: { category: ReflexCategory; label: string }[] = [
  { category: "articles", label: "a / the Kontrastı" },
  { category: "prepositions", label: "in / on / at Kontrastı" },
  { category: "tense", label: "Zaman Kontrastı" },
  { category: "make-do", label: "make / do Kontrastı" },
  { category: "since-for", label: "since / for Kontrastı" },
  { category: "all", label: "Türkçe Tuzak Kontrastı" },
];

const JP_REFLEX_ROTATION: { category: ReflexCategory; label: string }[] = [
  { category: "particles", label: "Edat Refleksi" },
  { category: "conjugation", label: "Fiil Çekimi" },
  { category: "all", label: "Çekim & Edat" },
];

export function levelIndex(lang: Lang, level: string): number {
  const idx = levels[lang].indexOf(level);
  return idx === -1 ? 0 : idx;
}

export function nextLevelFor(lang: Lang, level: string): string | undefined {
  const order = levels[lang];
  const idx = order.indexOf(level);
  if (idx === -1 || idx + 1 >= order.length) return undefined;
  return order[idx + 1];
}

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
  if (level === "Kana") {
    return Promise.resolve(
      KANA_UNITS.map(({ title, subtitle }) => ({ title, subtitle })),
    );
  }
  const loader = registry["./" + level + ".ts"];
  if (!loader) return Promise.resolve([]);
  return loader();
}

function chunkCards(cards: Card[], maxPerStep = 10): Card[][] {
  if (cards.length <= maxPerStep) return cards.length ? [cards] : [];
  const chunkCount = Math.ceil(cards.length / maxPerStep);
  const baseSize = Math.floor(cards.length / chunkCount);
  const rem = cards.length % chunkCount;
  const out: Card[][] = [];
  let cursor = 0;
  for (let c = 0; c < chunkCount; c++) {
    const size = baseSize + (c < rem ? 1 : 0);
    out.push(cards.slice(cursor, cursor + size));
    cursor += size;
  }
  return out;
}

function selectUnitKanji(
  unit: Unit,
  unitIndex: number,
  unitCount: number,
  unitCards: Card[],
  levelKanji: WritingCharacter[],
): WritingCharacter[] {
  if (!levelKanji.length) return [];
  const result: WritingCharacter[] = [];
  const seen = new Set<string>();
  const add = (k?: WritingCharacter) => {
    if (!k || seen.has(k.character)) return;
    seen.add(k.character);
    result.push(k);
  };
  // Always prioritize the unit's signature Kanji first
  if (unit.drawing) {
    add(levelKanji.find((k) => k.character === unit.drawing));
  }
  // Then include Kanji appearing inside this unit's vocabulary words
  const cardText = unitCards.map((c) => c.front).join("");
  for (const k of levelKanji) {
    if (cardText.includes(k.character)) add(k);
  }
  const sliceStart = Math.floor((unitIndex * levelKanji.length) / unitCount);
  const sliceEnd = Math.floor(((unitIndex + 1) * levelKanji.length) / unitCount);
  for (const k of levelKanji.slice(sliceStart, sliceEnd)) {
    add(k);
  }
  return result;
}

function buildKanaPath(): BuiltUnit[] {
  return KANA_UNITS.map((meta, unitIndex) => {
    const unitLessons = KANA_ROW_LESSONS.filter(
      (lesson) => lesson.unitIndex === unitIndex,
    );
    const prefix = `jp/Kana/${unitIndex}/`;
    const steps: Destination[] = unitLessons.map((lesson) => ({
      path: "/kana-lesson",
      kanaLessonId: lesson.id,
      title: lesson.title,
      shortLabel: lesson.shortLabel,
      nodeKind: "kana",
      step: prefix + lesson.id,
    }));

    // Final Kana unit ends with a Kana Mastery Exam that unlocks N5!
    if (unitIndex === KANA_UNITS.length - 1) {
      steps.push({
        path: "/kana",
        mode: "Ünite Testi",
        title: "Kana Bitirme Sınavı",
        shortLabel: "Kana Sınavı",
        nodeKind: "exam",
        step: prefix + "exam",
      });
    }

    return {
      title: meta.title,
      subtitle: meta.subtitle,
      steps,
      cards: [],
    };
  });
}

export function buildLevelPath({
  lang,
  active,
  units,
  library,
  grammar,
  stories,
  roleplays = [],
  kanji = [],
  legacyN5,
}: {
  lang: Lang;
  active: string;
  units: Unit[];
  library: Library;
  grammar: GrammarLibrary;
  stories: StoryLibrary;
  roleplays?: RoleplayScenario[];
  sounds?: Sound[];
  kanji?: WritingCharacter[];
  legacyN5?: Deck;
}): BuiltUnit[] {
  if (lang === "jp" && active === "Kana") {
    return buildKanaPath();
  }

  const jp = lang === "jp";
  const japaneseLevel = isJapaneseLevel(active) ? active : undefined;
  const levelKanji = japaneseLevel
    ? kanji.filter((entry) => !entry.level || entry.level === japaneseLevel)
    : [];

  return units.map((unit, i) => {
    const steps: Destination[] = [];
    const prefix = lang + "/" + active + "/" + i + "/";
    function add(d: Destination, id: string) {
      steps.push({ ...d, step: prefix + id });
    }

    function cardGroup({ deck, first, end }: CardRange) {
      const source =
        deck === "n5" ? legacyN5 : library[lang].find((d) => d.id === deck);
      return {
        name: source?.name ?? unit.title,
        cards: source?.cards.slice(first, end) ?? [],
      };
    }
    const cardGroups = [unit, ...(unit.extraCards ?? [])].map(cardGroup);
    const originalCards = cardGroups.flatMap(({ cards }) => cards);
    const expansion = unit.expansionCards && cardGroup(unit.expansionCards);
    const unitCards = [...originalCards, ...(expansion?.cards ?? [])];
    const unitKanji = jp
      ? selectUnitKanji(unit, i, units.length, unitCards, levelKanji)
      : [];

    // Separate chunks keep saved vocabulary step IDs tied to the same cards.
    function buildVocabSteps(
      cards: Card[],
      name: string,
      isExpansion = false,
      kanjiStart = 0,
    ) {
      const chunks = chunkCards(cards);
      const label = jp
        ? "Yeni Kelime & Kanji"
        : isExpansion ? "Günlük İngilizce" : "Kalıp & Kelime";
      return chunks.map((cards, chunkIdx): Destination => {
        const part = chunkIdx + 1;
        const originalId = part === 1 ? "cards" : `cards-${part}`;
        const stepId = isExpansion ? `cards-expansion-${part}` : originalId;
        const partSuffix =
          chunks.length > 1 ? ` (${part}/${chunks.length})` : "";
        const kanjiOffset = kanjiStart + chunkIdx * 2;
        const chunkKanji = unitKanji.slice(kanjiOffset, kanjiOffset + 2);
        const shortLabel = jp
          ? part === 1 ? "Kelime & Kanji" : `Kelime ${part}`
          : part === 1 ? "Kalıp & Kelime" : `Kalıplar ${part}`;
        return {
          path: "/vocab-lesson",
          nodeKind: "vocab",
          step: prefix + stepId,
          title: `${label} · ${name}${partSuffix}`,
          shortLabel: isExpansion
            ? `${jp ? "Ek Kelime" : label} ${part}`
            : shortLabel,
          vocabLesson: {
            title: label + partSuffix,
            unitTitle: unit.title,
            cards,
            kanji: jp && chunkKanji.length > 0 ? chunkKanji : undefined,
          },
        };
      });
    }
    const vocabSteps = buildVocabSteps(originalCards, cardGroups[0].name);
    if (expansion) {
      vocabSteps.push(
        ...buildVocabSteps(expansion.cards, expansion.name, true, vocabSteps.length * 2),
      );
    }

    // 2. Grammar (EN: Mikro Gramer & SVO | JP: Edat & Dil Bilgisi)
    const lessons = (unit.lessons ?? []).flatMap((id) =>
      grammar[lang].filter((lesson) => lesson.id === `${lang}/${id}`),
    );
    const grammarSteps: Destination[] = [];
    const turns = lessons.flatMap((lesson) => {
      const lessonTurns = lesson.exercises.map((exercise) => ({
        lesson,
        exercise,
      }));
      grammarSteps.push({
        title: (jp ? "Edat & Dil Bilgisi · " : "Mikro Gramer · ") + lesson.title,
        shortLabel: lesson.title,
        nodeKind: "grammar",
        path: "/grammar",
        step: prefix + lesson.id,
        grammar: { kind: "lesson", title: lesson.title, turns: lessonTurns },
      });
      return lessonTurns;
    });

    // Interleave vocab chunks and grammar lessons so learners never grind 50+ words before grammar!
    if (vocabSteps.length > 0) {
      steps.push(vocabSteps[0]);
      let vIdx = 1;
      let gIdx = 0;
      while (vIdx < vocabSteps.length || gIdx < grammarSteps.length) {
        if (gIdx < grammarSteps.length) steps.push(grammarSteps[gIdx++]);
        for (let k = 0; k < 2 && vIdx < vocabSteps.length; k++) {
          steps.push(vocabSteps[vIdx++]);
        }
      }
    } else {
      steps.push(...grammarSteps);
    }

    // 3. Language-Specific Reflex (JP: Çekim/Edat Refleksi | EN: Türkçe Tuzak Kontrastı)
    if (jp) {
      const focus = JP_REFLEX_ROTATION[i % JP_REFLEX_ROTATION.length];
      add(
        {
          path: "/reflex",
          nodeKind: "reflex",
          title: `Çekim & Edat Refleksi · ${focus.label}`,
          shortLabel: focus.label,
          reflexCategory: focus.category,
          reflexLevel: active,
        },
        "reflex",
      );
    } else {
      const focus = EN_CONTRAST_ROTATION[i % EN_CONTRAST_ROTATION.length];
      add(
        {
          path: "/reflex",
          nodeKind: "reflex",
          title: `Türkçe Tuzak Kontrastı · ${focus.label}`,
          shortLabel: focus.label,
          reflexCategory: focus.category,
          reflexLevel: active,
        },
        "reflex",
      );
    }

    // 4. Tap-to-Translate Mini Story (EN: Mini Diyalog | JP: Mini Hikâye)
    const unitStories = stories[lang].filter((s) =>
      unit.stories?.includes(s.id.split("/")[1]),
    );
    for (const story of unitStories) {
      add(
        {
          title: (jp ? "Mini Hikâye · " : "Mini Diyalog · ") + story.titleTr,
          shortLabel: story.titleTr,
          nodeKind: "story",
          path: "/reading",
          story: story.id,
        },
        story.id,
      );
    }

    // 5. Listening & Shadowing (Auto-adapts to silent reading/Cloze in Silent Metro Mode)
    const wordIds = unitCards.map(({ id }) => id);
    if (wordIds.length || unitStories.length) {
      add(
        {
          title: "Dinleme & Gölgeleme",
          shortLabel: "Dinleme & Gölgeleme",
          nodeKind: "listen",
          path: "/listening",
          mode: "start",
          listening: { wordIds, storyIds: unitStories.map(({ id }) => id) },
        },
        "listen",
      );
    }

    // Rehearse the unit's conversation immediately before its exam.
    const unitRoleplay = roleplays.find(
      (r) => r.lang === lang && r.level === active && r.unitIndex === i,
    );
    if (unitRoleplay) {
      add(
        {
          title: `Rol Yapma · ${unitRoleplay.titleTr}`,
          shortLabel: `Rol · ${unitRoleplay.titleTr}`,
          nodeKind: "roleplay",
          path: "/roleplay",
          roleplayId: unitRoleplay.id,
        },
        "roleplay",
      );
    }

    // 6. Unlocking Unit Exam (Mixed Vocab + Grammar + Reading + Listening/Silent)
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
            title: "Ünite Sınavı",
            shortLabel: "Ünite Sınavı",
            nodeKind: "exam",
            path: "/unit-test",
            unitTest,
          },
          "test",
        );
      } else {
        add(
          {
            title: "Ünite Sınavı",
            shortLabel: "Ünite Sınavı",
            nodeKind: "exam",
            path: "/grammar",
            grammar: {
              title: "Ünite Sınavı · " + unit.title,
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
  for (
    let idx = 0;
    idx < vocabPool.length && selectedVocab.length < 3;
    idx += vocabStep
  ) {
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
      cardId: card.id,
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
        lessonId: lesson.id,
        exerciseId: ex.id,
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
  for (
    let i = 0;
    i < listeningCandidates.length && listeningItems.length < 1;
    i++
  ) {
    const card = listeningCandidates[i];
    const { options, answer } = rotateOptions(
      card.meaning!,
      pickDistractors(card.id, card.meaning!),
      i + 2,
    );
    listeningItems.push({
      kind: "listening",
      id: `ut-listen-card-${card.id}`,
      cardId: card.id,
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
      sentenceSource.sentences[
        Math.min(1, sentenceSource.sentences.length - 1)
      ];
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
    title: "Ünite Sınavı · " + unitTitle,
    unitTitle,
    items,
  };
}
