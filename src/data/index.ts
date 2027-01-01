import type { GrammarLibrary, Lesson } from "../modules/grammar/model";
import type { Story, StoryLibrary } from "../modules/reading/model";
import type { RoleplayScenario } from "../modules/roleplay/model";
import {
  advancedDecks,
  englishDecks,
  englishExpansionDecks,
  intermediateDecks,
  japaneseDecks,
  japaneseExpansionPacks,
  n5Themes,
  n4Themes,
  advancedJapaneseThemes,
  upperIntermediateDecks,
} from "./decks";

export type Lang = "en" | "jp";
export type Card = {
  id: string;
  front: string;
  meaning?: string;
  hint?: string;
  theme?: string;
  romaji?: string;
  reading?: string;
  furigana?: string;
  example: string;
  exampleKana?: string;
  exampleRomaji?: string;
  translation: string;
};
export type Deck = { id: string; name: string; cards: Card[] };
export type Library = Record<Lang, Deck[]>;
export const japaneseLevels = ["N5", "N4", "N3", "N2", "N1"] as const;
export type JapaneseLevel = (typeof japaneseLevels)[number];
export type WritingGroup = "hiragana" | "katakana" | "kanji";
export type WritingCharacter = {
  character: string;
  level?: JapaneseLevel;
  meaning?: string;
  romaji?: string;
  strokes?: number;
  on?: string;
  kun?: string;
  example: {
    text: string;
    translation: string;
    furigana?: string;
    reading?: string;
    note?: string;
    romaji?: string;
  };
};
export type WritingLibrary = Record<WritingGroup, WritingCharacter[]>;
const packs = import.meta.glob("./*/*.json", {
  eager: true,
  query: "?url&no-inline",
  import: "default",
}) as Record<string, string>;
const names = { en: englishDecks, jp: japaneseDecks };
export const missing: string[] = [];
const titles: Record<string, string> = {
  grammar: "Dil Bilgisi",
  stories: "Okuma",
  kanji_writing: "Kanji çizimi",
  sounds: "Kana sesleri",
  grammar_b1: "B1 Dil Bilgisi",
  stories_b1: "B1 Okuma",
  grammar_b2: "B2 Dil Bilgisi",
  stories_b2: "B2 Okuma",
  grammar_c1: "C1 Dil Bilgisi",
  stories_c1: "C1 Okuma",
  contrast_drills: "İngilizce Kontrast Refleksi",
  roleplays: "Rol Yapma Diyalogları",
  ...englishDecks,
  ...englishExpansionDecks,
  ...intermediateDecks,
  ...upperIntermediateDecks,
  ...advancedDecks,
  ...japaneseDecks,
  n5_expansion: "N5 Temalı Kelimeler",
  ...Object.fromEntries(
    Object.entries(japaneseExpansionPacks).map(([level, id]) => [
      id,
      `${level} Günlük Kelime Paketi`,
    ]),
  ),
  n4: "N4 Kelimeler",
  ...Object.fromEntries(
    japaneseLevels.slice(2).flatMap((level) => {
      const suffix = level.toLowerCase();
      return [
        [suffix, `${level} Kelimeler`],
        [`grammar_${suffix}`, `${level} Dil Bilgisi`],
        [`stories_${suffix}`, `${level} Okuma`],
        [`kanji_writing_${suffix}`, `${level} Kanji çizimi`],
      ];
    }),
  ),
  grammar_n5: "N5 Ek Dil Bilgisi",
  grammar_n4: "N4 Dil Bilgisi",
  stories_n5: "N5 Ek Okuma",
  stories_n4: "N4 Okuma",
  kanji_writing_n5: "N5 Ek Kanji çizimi",
  kanji_writing_n4: "N4 Kanji çizimi",
};
export type Sound = {
  kana: string;
  romaji: string;
  kind: string;
  meaning?: string;
};
const packRequests = new Map<string, Promise<unknown[]>>();

function loadPack(key: string) {
  let request = packRequests.get(key);
  if (!request) {
    request = (async () => {
      try {
        const response = await fetch(packs[key]);
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!Array.isArray(data) || !data.length) throw Error();
        return data;
      } catch {
        const [, lang, file] = key.split("/");
        const title = titles[file.replace(/\.json$/, "")];
        missing.push((lang === "jp" ? "Japonca" : "İngilizce") + " · " + title);
        return [];
      }
    })();
    packRequests.set(key, request);
  }
  return request;
}

async function loadPacks(keys: string[]) {
  const results = await Promise.all(keys.map(loadPack));
  const data = new Map(keys.map((key, index) => [key, results[index]]));
  return <T>(lang: Lang, id: string): T[] =>
    (data.get(`./${lang}/${id}.json`) as T[] | undefined) ?? [];
}

function decks(
  lang: Lang,
  labels: Record<string, string>,
  rows: Awaited<ReturnType<typeof loadPacks>>,
): Deck[] {
  return Object.entries(labels).flatMap(([id, name]) => {
    const cards = rows<Card>(lang, id).map((card) => ({
      ...card,
      id: id + "/" + card.front,
    }));
    return cards.length ? [{ id, name, cards }] : [];
  });
}

const levelDecks = {
  A1: {},
  A2: {},
  B1: intermediateDecks,
  B2: upperIntermediateDecks,
  C1: advancedDecks,
};
export type LazyEnglishLevel = keyof typeof levelDecks;
export const lazyEnglishLevels = Object.keys(levelDecks) as LazyEnglishLevel[];
export function isLazyEnglishLevel(level?: string): level is LazyEnglishLevel {
  return lazyEnglishLevels.some((entry) => entry === level);
}

function levelPacks(level: LazyEnglishLevel) {
  const suffix = level.toLowerCase();
  const expansion = `${suffix}_expansion` as keyof typeof englishExpansionDecks;
  const labels = {
    ...levelDecks[level],
    [expansion]: englishExpansionDecks[expansion],
  };
  const baseLevel = level === "A1" || level === "A2";
  const grammar = baseLevel ? undefined : "grammar_" + suffix;
  const stories = baseLevel ? undefined : "stories_" + suffix;
  const keys = [
    ...Object.keys(labels),
    ...(grammar && stories ? [grammar, stories] : []),
  ].map(
    (id) => `./en/${id}.json`,
  );
  return { labels, keys, grammar, stories };
}
function jlptPacks(level: JapaneseLevel) {
  const suffix = level.toLowerCase();
  return [
    suffix,
    `grammar_${suffix}`,
    `stories_${suffix}`,
    `kanji_writing_${suffix}`,
  ];
}
const japanesePacks: Record<JapaneseLevel, string[]> = {
  N5: [
    "n5",
    "n5_expansion",
    "grammar",
    "grammar_n5",
    "stories",
    "stories_n5",
    "kanji_writing",
    "kanji_writing_n5",
  ],
  N4: jlptPacks("N4"),
  N3: jlptPacks("N3"),
  N2: jlptPacks("N2"),
  N1: jlptPacks("N1"),
};
const lazyKeys = new Set([
  "./en/contrast_drills.json",
  "./en/roleplays.json",
  "./jp/roleplays.json",
  ...lazyEnglishLevels.flatMap((level) => levelPacks(level).keys),
  ...Object.values(japanesePacks)
    .flat()
    .map((id) => `./jp/${id}.json`),
  ...Object.values(japaneseExpansionPacks).map((id) => `./jp/${id}.json`),
]);

export type ContrastCategory =
  | "articles"
  | "tense"
  | "make-do"
  | "since-for"
  | "prepositions";

export type ContrastDrillItem = {
  id: string;
  level: "A1" | "A2" | "B1" | "B2" | "C1";
  category: ContrastCategory;
  promptTr: string;
  sentence: string;
  options: string[];
  answer: number;
  tipTr: string;
};

let contrastRequest: Promise<ContrastDrillItem[]> | undefined;
export function loadEnglishContrastDrills(): Promise<ContrastDrillItem[]> {
  return (contrastRequest ??= loadPack("./en/contrast_drills.json") as Promise<
    ContrastDrillItem[]
  >);
}

const roleplayRequests: Partial<Record<Lang, Promise<RoleplayScenario[]>>> = {};
export function loadRoleplays(lang: Lang): Promise<RoleplayScenario[]> {
  return (roleplayRequests[lang] ??= loadPack(
    `./${lang}/roleplays.json`,
  ) as Promise<RoleplayScenario[]>);
}

async function loadEnglishLevelPacks(level: LazyEnglishLevel) {
  const { keys, labels, grammar, stories } = levelPacks(level);
  const rows = await loadPacks(keys);
  return {
    decks: decks("en", labels, rows),
    lessons: grammar ? rows<Lesson>("en", grammar) : [],
    stories: stories ? rows<Story>("en", stories) : [],
  };
}

export type EnglishLevelContent = Awaited<
  ReturnType<typeof loadEnglishLevelPacks>
>;
const requests: Partial<
  Record<LazyEnglishLevel, Promise<EnglishLevelContent>>
> = {};
export function loadEnglishLevel(level: LazyEnglishLevel) {
  return (requests[level] ??= loadEnglishLevelPacks(level));
}

const japaneseRequests: Partial<
  Record<JapaneseLevel, Promise<JapaneseContent>>
> = {};

export function isJapaneseLevel(level?: string): level is JapaneseLevel {
  return japaneseLevels.some((entry) => entry === level);
}

export async function loadJapaneseWriting(level: JapaneseLevel) {
  const suffix = level.toLowerCase();
  const ids = [
    ...(level === "N5" ? ["kanji_writing"] : []),
    `kanji_writing_${suffix}`,
  ];
  const rows = await loadPacks(ids.map((id) => `./jp/${id}.json`));
  return ids.flatMap((id) =>
    rows<WritingCharacter>("jp", id).map((entry) => ({ ...entry, level })),
  );
}

async function loadJapaneseLevelPacks(level: JapaneseLevel) {
  const expansionPack = japaneseExpansionPacks[level];
  const [rows, kanji] = await Promise.all([
    loadPacks(
      [...japanesePacks[level], expansionPack]
        .filter((id) => !id.startsWith("kanji_writing"))
        .map((id) => `./jp/${id}.json`),
    ),
    loadJapaneseWriting(level),
  ]);
  const suffix = level.toLowerCase();
  const pack = level === "N5" ? "n5_expansion" : suffix;
  const themes =
    level === "N5"
      ? n5Themes
      : level === "N4"
        ? n4Themes
        : advancedJapaneseThemes[level];
  const legacyN5 = decks("jp", { n5: japaneseDecks.n5 }, rows)[0];
  const cards = [
    ...rows<Card>("jp", pack).map((card) => ({
      ...card,
      id: `${pack}/${card.front}`,
    })),
    ...(legacyN5?.cards ?? []),
  ];
  const themedDecks = Object.entries(themes).flatMap(([theme, name]) => {
    const id = `${level.toLowerCase()}_${theme}`;
    const items = cards.filter((card) => card.theme === theme);
    return items.length
      ? [
          {
            id,
            name: `${level} · ${name}`,
            cards: items,
          },
        ]
      : [];
  });
  const expansionThemes =
    level === "N1"
      ? { ...advancedJapaneseThemes.N1, media: "Gündem ve Haber Dili" }
      : themes;
  const expansionCards = rows<Card>("jp", expansionPack);
  const expansionDecks = Object.entries(expansionThemes).flatMap(([theme, name]) => {
    const cards = expansionCards
      .filter((card) => card.theme === theme)
      .map((card) => ({ ...card, id: `${expansionPack}/${card.front}` }));
    return cards.length
      ? [{
          id: `${expansionPack}_${theme}`,
          name: `${level} Ek Kelimeler · ${name}`,
          cards,
        }]
      : [];
  });
  return {
    decks: [...themedDecks, ...expansionDecks],
    legacyN5,
    lessons: [
      ...rows<Lesson>("jp", "grammar"),
      ...rows<Lesson>("jp", "grammar_" + suffix),
    ],
    stories: [
      ...rows<Story>("jp", "stories"),
      ...rows<Story>("jp", "stories_" + suffix),
    ],
    kanji,
  };
}

export type JapaneseContent = Awaited<
  ReturnType<typeof loadJapaneseLevelPacks>
>;
export function loadJapaneseLevel(level: JapaneseLevel) {
  return (japaneseRequests[level] ??= loadJapaneseLevelPacks(level));
}

export async function loadContent() {
  const rows = await loadPacks(
    Object.keys(packs).filter((key) => !lazyKeys.has(key)),
  );
  const library: Library = {
    en: decks("en", names.en, rows),
    jp: decks("jp", names.jp, rows),
  };
  const grammar: GrammarLibrary = {
    en: rows<Lesson>("en", "grammar"),
    jp: [],
  };
  const stories: StoryLibrary = {
    en: rows<Story>("en", "stories"),
    jp: [],
  };
  function kana(group: "hiragana" | "katakana") {
    return (
      library.jp
        .find(({ id }) => id === group)
        ?.cards.map((card) => ({
          character: card.front,
          romaji: card.romaji,
          example: { text: card.example, translation: card.translation },
        })) ?? []
    );
  }
  const writing: WritingLibrary = {
    hiragana: kana("hiragana"),
    katakana: kana("katakana"),
    kanji: [],
  };
  return {
    library,
    grammar,
    stories,
    writing,
    sounds: rows<Sound>("jp", "sounds"),
  };
}
