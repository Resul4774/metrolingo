import grammar from "./grammar";
import reading from "./reading";
export const activeRoutes = {
  grammar,
  reading,
  practice: { path: "/practice", title: "Alıştırma" },
  stats: { path: "/stats", title: "İlerleme" },
};

export const pagePaths = [
  "/",
  "/decks",
  activeRoutes.stats.path,
  "/settings",
  activeRoutes.grammar.path,
  activeRoutes.reading.path,
  activeRoutes.practice.path,
];

export const practicePaths = [
  "/writing",
  "/listening",
  "/kana",
  "/reflex",
  "/shadowing",
  "/unit-test",
];
export const cardPath = "/cards";
