import grammar from "./grammar";
import reading from "./reading";
export const activeRoutes = {
  grammar,
  reading,
  practice: { path: "/practice", title: "Alıştırma" },
  stats: { path: "/stats", title: "Profil" },
};

export const pagePaths = [
  "/",
  "/decks",
  "/profile",
  "/settings",
  activeRoutes.grammar.path,
  activeRoutes.reading.path,
  activeRoutes.practice.path,
  activeRoutes.stats.path,
];

export const practicePaths = [
  "/writing",
  "/listening",
  "/kana",
  "/kana-lesson",
  "/vocab-lesson",
  "/reflex",
  "/shadowing",
  "/roleplay",
  "/unit-test",
];
export const cardPath = "/cards";
