export type HapticKind = "correct" | "incorrect";

const patterns: Record<HapticKind, number | number[]> = {
  correct: 15,
  incorrect: [35, 45, 35],
};

export function triggerHaptic(kind: HapticKind, enabled = true): boolean {
  if (!enabled) return false;
  if (
    typeof navigator === "undefined" ||
    typeof navigator.vibrate !== "function"
  )
    return false;
  try {
    return Boolean(navigator.vibrate(patterns[kind]));
  } catch {
    return false;
  }
}
