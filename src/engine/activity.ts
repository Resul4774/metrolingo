import type { Lang } from "../data";
import { day } from "./srs";

export type DailyActivity = Record<Lang, Record<string, number>>;
export type WritingResult = { attempts: number; mastered: boolean };
export type ListeningResult = {
  completed: number;
  answered: number;
  correct: number;
};

export function recordActivity(
  activity: DailyActivity,
  lang: Lang,
  date = day(),
) {
  return {
    ...activity,
    [lang]: { ...activity[lang], [date]: (activity[lang][date] ?? 0) + 1 },
  };
}

export function totalActivity(activity: DailyActivity) {
  const total = { ...activity.en };
  for (const [date, count] of Object.entries(activity.jp))
    total[date] = (total[date] ?? 0) + count;
  return total;
}
