import type { Lang } from "../../data";

export type GrammarText = { text: string; furigana?: string; romaji?: string };
type ExerciseBase = { id: string; prompt: string; feedback: string };
export type Exercise = ExerciseBase &
  (
    | {
        type: "fill";
        sentence: GrammarText;
        options: GrammarText[];
        answer: number;
      }
    | { type: "build"; chips: GrammarText[]; order: number[] }
    | { type: "type"; answer: GrammarText; acceptedAnswers: string[] }
  );
export type Lesson = {
  id: string;
  title: string;
  explanation: string;
  formula: string;
  formulaRomaji?: string;
  examples: (GrammarText & { translation: string })[];
  exercises: Exercise[];
};
export type GrammarLibrary = Record<Lang, Lesson[]>;
export type GrammarProgress = {
  lessons: Record<
    string,
    { attempts: number; correct: number; completions: number }
  >;
  mistakes: Record<string, { misses: number; streak: number }>;
};

export const masteryTarget = 2;

export function recordAnswer(
  grammar: GrammarProgress,
  lessonId: string,
  exerciseId: string,
  correct: boolean,
  completed: boolean,
): GrammarProgress {
  const lesson = grammar.lessons[lessonId] ?? {
    attempts: 0,
    correct: 0,
    completions: 0,
  };
  const previous = grammar.mistakes[exerciseId];
  const mistakes = { ...grammar.mistakes };
  if (!correct) {
    mistakes[exerciseId] = { misses: (previous?.misses ?? 0) + 1, streak: 0 };
  } else if (previous && previous.streak < masteryTarget) {
    mistakes[exerciseId] = { ...previous, streak: previous.streak + 1 };
  }
  return {
    lessons: {
      ...grammar.lessons,
      [lessonId]: {
        attempts: lesson.attempts + 1,
        correct: lesson.correct + Number(correct),
        completions: lesson.completions + Number(completed),
      },
    },
    mistakes,
  };
}

function normalizeAnswer(value: string, lang: Lang) {
  const text = value.normalize("NFKC").toLowerCase().replace(/['’‘]/gu, "");
  if (lang === "jp") {
    return text
      .replace(/[\p{P}\s]/gu, "")
      .replace(/[ァ-ヶ]/gu, (kana) =>
        String.fromCharCode(kana.charCodeAt(0) - 0x60),
      );
  }
  return text.replace(/[\p{P}\s]+/gu, " ").trim();
}

export function isTypedAnswer(
  exercise: Extract<Exercise, { type: "type" }>,
  value: string,
  lang: Lang,
) {
  const normalized = normalizeAnswer(value, lang);
  const { text, furigana, romaji } = exercise.answer;
  return (
    !!normalized &&
    [text, furigana, romaji, ...exercise.acceptedAnswers].some(
      (answer) => answer && normalizeAnswer(answer, lang) === normalized,
    )
  );
}

export function isBuiltAnswer(
  exercise: Extract<Exercise, { type: "build" }>,
  placed: number[],
) {
  return (
    placed.length === exercise.order.length &&
    exercise.order.every(
      (chip, index) =>
        exercise.chips[chip].text === exercise.chips[placed[index]]?.text,
    )
  );
}
