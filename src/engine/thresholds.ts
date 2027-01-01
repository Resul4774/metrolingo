export const LESSON_PASS_PCT = 70;
export const EXAM_PASS_PCT = 80;
export const STORY_PASS_PCT = 66;

export function calcAccuracy(correct: number, total: number): number {
  return total <= 0 ? 100 : Math.round((correct / total) * 100);
}

export function isPassed(
  correct: number,
  total: number,
  threshold = LESSON_PASS_PCT,
): boolean {
  return total <= 0 ? true : calcAccuracy(correct, total) >= threshold;
}
