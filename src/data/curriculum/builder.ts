import type { Card, Deck, Lang, Library, Sound } from "..";
import { isJapaneseLevel, japaneseLevels } from "..";
import type { GrammarLibrary } from "../../modules/grammar/model";
import type { StoryLibrary } from "../../modules/reading/model";
import type { Destination } from "../../engine/session";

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
    if (turns.length)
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
    return { ...unit, steps, cards: unitCards };
  });
}
