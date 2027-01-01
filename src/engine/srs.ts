import type { Card } from "../data";
export type Schedule = {
  reps: number;
  interval: number;
  ease: number;
  due: number;
};
export type Grade = 1 | 3 | 4 | 5;
export function review(
  previous: Schedule | undefined,
  grade: Grade,
  now = Date.now(),
): Schedule {
  const old = previous ?? { reps: 0, interval: 0, ease: 2.5, due: 0 };
  const reps = grade < 3 ? 0 : old.reps + 1;
  const interval =
    reps === 0
      ? 0
      : reps === 1
        ? 1
        : reps === 2
          ? 6
          : Math.min(36500, Math.round(old.interval * old.ease));
  const miss = 5 - grade;
  const ease = Math.max(1.3, old.ease + 0.1 - miss * (0.08 + miss * 0.02));
  return {
    reps,
    interval,
    ease,
    due: now + (interval ? interval * 86400000 : 60000),
  };
}
export type Progress = Record<string, Schedule>;
export function queue(cards: Card[], progress: Progress, now = Date.now()) {
  const priority = (card: Card) => {
    const s = progress[card.id];
    return !s ? 1 : s.due <= now ? 0 : 2;
  };
  return [...cards].sort(
    (a, b) =>
      priority(a) - priority(b) ||
      (progress[a.id]?.due ?? 0) - (progress[b.id]?.due ?? 0),
  );
}
export function day(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function streak(history: Record<string, number>, date = new Date()) {
  const d = new Date(date);
  if (!history[day(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (history[day(d)]) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
