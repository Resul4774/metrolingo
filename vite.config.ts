import daily from "./src/data/en/daily.json";
import work from "./src/data/en/work.json";
import travel from "./src/data/en/travel.json";
import shopping from "./src/data/en/shopping.json";
import time from "./src/data/en/time.json";
import feelings from "./src/data/en/feelings.json";
import a1_expansion from "./src/data/en/a1_expansion.json";
import a2_expansion from "./src/data/en/a2_expansion.json";
import b1_expansion from "./src/data/en/b1_expansion.json";
import b2_expansion from "./src/data/en/b2_expansion.json";
import c1_expansion from "./src/data/en/c1_expansion.json";
import b1_phrasal from "./src/data/en/b1_phrasal.json";
import b1_workplace from "./src/data/en/b1_workplace.json";
import b1_opinions from "./src/data/en/b1_opinions.json";
import b1_idioms from "./src/data/en/b1_idioms.json";
import b1_problems from "./src/data/en/b1_problems.json";
import b2_leadership from "./src/data/en/b2_leadership.json";
import b2_coordination from "./src/data/en/b2_coordination.json";
import b2_collocations from "./src/data/en/b2_collocations.json";
import b2_debate from "./src/data/en/b2_debate.json";
import b2_idioms from "./src/data/en/b2_idioms.json";
import b2_recovery from "./src/data/en/b2_recovery.json";
import c1_precision from "./src/data/en/c1_precision.json";
import c1_executive from "./src/data/en/c1_executive.json";
import c1_idioms from "./src/data/en/c1_idioms.json";
import c1_collocations from "./src/data/en/c1_collocations.json";
import c1_rhetoric from "./src/data/en/c1_rhetoric.json";
import grammar from "./src/data/en/grammar.json";
import grammar_b1 from "./src/data/en/grammar_b1.json";
import grammar_b2 from "./src/data/en/grammar_b2.json";
import grammar_c1 from "./src/data/en/grammar_c1.json";
import stories from "./src/data/en/stories.json";
import stories_b1 from "./src/data/en/stories_b1.json";
import stories_b2 from "./src/data/en/stories_b2.json";
import stories_c1 from "./src/data/en/stories_c1.json";
import jphiragana from "./src/data/jp/hiragana.json";
import jpkatakana from "./src/data/jp/katakana.json";
import n5 from "./src/data/jp/n5.json";
import jpgrammar from "./src/data/jp/grammar.json";
import jpstories from "./src/data/jp/stories.json";
import jpkanji_writing from "./src/data/jp/kanji_writing.json";
import n5_expansion from "./src/data/jp/n5_expansion.json";
import n5_daily_expansion from "./src/data/jp/n5_daily_expansion.json";
import n4_expansion from "./src/data/jp/n4_expansion.json";
import n3_expansion from "./src/data/jp/n3_expansion.json";
import n2_expansion from "./src/data/jp/n2_expansion.json";
import n1_expansion from "./src/data/jp/n1_expansion.json";
import n4 from "./src/data/jp/n4.json";
import jpgrammar_n5 from "./src/data/jp/grammar_n5.json";
import jpgrammar_n4 from "./src/data/jp/grammar_n4.json";
import jpstories_n5 from "./src/data/jp/stories_n5.json";
import jpstories_n4 from "./src/data/jp/stories_n4.json";
import jpkanji_n5 from "./src/data/jp/kanji_writing_n5.json";
import jpkanji_n4 from "./src/data/jp/kanji_writing_n4.json";
import n3 from "./src/data/jp/n3.json";
import jpgrammar_n3 from "./src/data/jp/grammar_n3.json";
import jpstories_n3 from "./src/data/jp/stories_n3.json";
import jpkanji_n3 from "./src/data/jp/kanji_writing_n3.json";
import n2 from "./src/data/jp/n2.json";
import jpgrammar_n2 from "./src/data/jp/grammar_n2.json";
import jpstories_n2 from "./src/data/jp/stories_n2.json";
import jpkanji_n2 from "./src/data/jp/kanji_writing_n2.json";
import n1 from "./src/data/jp/n1.json";
import jpgrammar_n1 from "./src/data/jp/grammar_n1.json";
import jpstories_n1 from "./src/data/jp/stories_n1.json";
import jpkanji_n1 from "./src/data/jp/kanji_writing_n1.json";
import japaneseRoleplays from "./src/data/jp/roleplays.json";
import { roleplayStepId } from "./src/modules/roleplay/model";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { cardPath, pagePaths, practicePaths } from "./src/modules/routes";

const routeEntries = [...pagePaths.slice(1), cardPath, ...practicePaths].map(
  (path) => `${path.slice(1)}/index.html`,
);
const spaEntries = ["404.html", ...routeEntries];

function pagesEntries(): Plugin {
  return {
    name: "metrolingo-pages-entries",
    apply: "build",
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const index = bundle["index.html"];
        if (index?.type !== "asset") throw new Error("Missing SPA entry HTML");

        for (const fileName of spaEntries) {
          this.emitFile({ type: "asset", fileName, source: index.source });
        }
      },
    },
  };
}

const lessons = [
  ...grammar,
  ...grammar_b1,
  ...grammar_b2,
  ...grammar_c1,
  ...jpgrammar,
  ...jpgrammar_n5,
  ...jpgrammar_n4,
  ...jpgrammar_n3,
  ...jpgrammar_n2,
  ...jpgrammar_n1,
];
const readingStories = [
  ...stories,
  ...stories_b1,
  ...stories_b2,
  ...stories_c1,
  ...jpstories,
  ...jpstories_n5,
  ...jpstories_n4,
  ...jpstories_n3,
  ...jpstories_n2,
  ...jpstories_n1,
];
const cardPacks = {
  daily,
  work,
  travel,
  shopping,
  time,
  feelings,
  a1_expansion,
  a2_expansion,
  b1_phrasal,
  b1_workplace,
  b1_opinions,
  b1_idioms,
  b1_problems,
  b1_expansion,
  b2_leadership,
  b2_coordination,
  b2_collocations,
  b2_debate,
  b2_idioms,
  b2_recovery,
  b2_expansion,
  c1_precision,
  c1_executive,
  c1_idioms,
  c1_collocations,
  c1_rhetoric,
  c1_expansion,
  hiragana: jphiragana,
  katakana: jpkatakana,
  n5,
  n5_expansion,
  n5_daily_expansion,
  n4,
  n4_expansion,
  n3,
  n3_expansion,
  n2,
  n2_expansion,
  n1,
  n1_expansion,
};
const kanjiCharacters = [
  ...jpkanji_writing,
  ...jpkanji_n5,
  ...jpkanji_n4,
  ...jpkanji_n3,
  ...jpkanji_n2,
  ...jpkanji_n1,
].map(({ character }) => character);

export default defineConfig(({ command, isPreview }) => ({
  base: command === "build" || isPreview ? "/metrolingo/" : "/",
  // Keep backup validation independent from the availability of individual cached packs.
  define: {
    __CATALOG__: JSON.stringify({
      cards: Object.entries(cardPacks).flatMap(([deck, rows]) =>
        rows.map(({ front }) => `${deck}/${front}`),
      ),
      characters: [...jphiragana, ...jpkatakana]
        .map((c) => c.front)
        .concat(kanjiCharacters),
      kanji: kanjiCharacters,
      japaneseRoleplaySteps: (
        japaneseRoleplays as Parameters<typeof roleplayStepId>[0][]
      ).map(roleplayStepId),
      lessons: lessons.map((l) => [l.id, l.exercises.length]),
      exercises: lessons.flatMap((l) => l.exercises.map((e) => e.id)),
      stories: readingStories.map((s) => [s.id, s.questions.length]),
    }),
  },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      includeManifestIcons: false,
      registerType: "autoUpdate",
      manifest: {
        name: "MetroLingo",
        short_name: "MetroLingo",
        lang: "tr",
        start_url: "./",
        scope: "./",
        display: "standalone",
        theme_color: "#0c101a",
        background_color: "#0c101a",
        icons: [192, 512].map((size) => ({
          src: "icon-" + size + ".png",
          sizes: size + "x" + size,
          type: "image/png",
        })),
      },
      workbox: {
        globPatterns: ["**/*.{html,js,css,json,svg,png}"],
        globIgnores: spaEntries,
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
      },
    }),
    pagesEntries(),
  ],
}));
