import type { Card, Deck, JapaneseLevel, Lang } from "../../data";

export type Token = {
  surface: string;
  reading?: string;
  legacyUnannotated?: boolean;
  romaji?: string;
  meaningTr: string;
  note: string;
};

export type Sentence = {
  tokens: Token[];
  ending: string;
  translationTr: string;
};

export function sentenceText(sentence: Sentence, lang: Lang) {
  return (
    sentence.tokens
      .map(({ surface }) => surface)
      .join(lang === "jp" ? "" : " ") + sentence.ending
  );
}

export function sentenceReading(sentence: Sentence) {
  return (
    sentence.tokens.map(({ reading, surface }) => reading ?? surface).join("") +
    sentence.ending
  );
}

export function sentenceRomaji(sentence: Sentence) {
  const ending =
    { "。": ".", "？": "?", "！": "!" }[sentence.ending] ?? sentence.ending;
  return (
    sentence.tokens.map(({ romaji, surface }) => romaji ?? surface).join(" ") +
    ending
  );
}

export type Story = {
  id: string;
  title: string;
  titleTr: string;
  level: "A1" | "A2" | "B1" | "B2" | "C1" | JapaneseLevel;
  readTime: string;
  contextTr: string;
  sentences: Sentence[];
  questions: {
    promptTr: string;
    optionsTr: string[];
    answer: number;
    feedbackTr: string;
    evidence: number;
  }[];
};

export type StoryLibrary = Record<Lang, Story[]>;
export type StoryResult = { completed: true; score: number };
export type ReadingProgress = {
  stories: Record<string, StoryResult>;
  vocabulary: Record<Lang, Record<string, Card>>;
};

export function emptyReading(): ReadingProgress {
  return { stories: {}, vocabulary: { en: {}, jp: {} } };
}

export const readingDeckId = "reading";

export function readingDeck(reading: ReadingProgress, lang: Lang): Deck {
  return {
    id: readingDeckId,
    name: "Okumadan Kaydedilenler",
    cards: Object.values(reading.vocabulary[lang]),
  };
}

export function vocabularyId(
  lang: Lang,
  surface: string,
  reading?: string,
  meaning?: string,
) {
  const word = surface.normalize("NFC").trim().toLowerCase();
  return JSON.stringify([
    readingDeckId,
    lang,
    word,
    reading ?? "",
    ...(meaning
      ? [meaning.normalize("NFC").trim().toLocaleLowerCase("tr")]
      : []),
  ]);
}

export function vocabularyCard(
  lang: Lang,
  sentence: Sentence,
  token: Token,
): Card {
  return {
    id: vocabularyId(
      lang,
      token.surface,
      token.legacyUnannotated ? undefined : token.reading,
      token.meaningTr,
    ),
    front: token.surface,
    meaning: token.meaningTr,
    hint: token.note,
    ...(token.reading ? { furigana: token.reading } : {}),
    ...(token.romaji ? { romaji: token.romaji } : {}),
    example: sentenceText(sentence, lang),
    ...(lang === "jp" && sentence.tokens.every(({ reading }) => reading)
      ? { exampleKana: sentenceReading(sentence) }
      : {}),
    ...(lang === "jp" && sentence.tokens.every(({ romaji }) => romaji)
      ? { exampleRomaji: sentenceRomaji(sentence) }
      : {}),
    translation: sentence.translationTr,
  };
}
