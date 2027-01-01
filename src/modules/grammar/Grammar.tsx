import { Canvas3D } from "../../components/Canvas3D";
import { useFilter } from "../../components/Filter";
import { useDraft } from "../../engine/session";
import type { Change } from "../../db/storage";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock3,
  RotateCcw,
  X,
} from "lucide-react";
import type { State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { playSfx } from "../../engine/sfx";
import {
  effectiveScopeLabel,
  lessonLevel,
  scopeLessonsForLevel,
} from "../../engine/scope";
import {
  calcAccuracy,
  EXAM_PASS_PCT,
  isPassed,
  LESSON_PASS_PCT,
} from "../../engine/thresholds";
import { Options } from "../flashcards/Session";
import { ListenButton, SilentToggle } from "../practice/Audio";
import {
  isBuiltAnswer,
  isTypedAnswer,
  masteryTarget,
  recordAnswer,
  type Exercise,
  type GrammarText,
  type Lesson,
} from "./model";

type Turn = { lesson: Lesson; exercise: Exercise };
export type GrammarRound = {
  kind: "lesson" | "mix" | "review";
  title: string;
  turns: Turn[];
};
type Settings = Pick<State, "lang" | "furigana" | "romaji">;
const mixedTitle = "5 Dakikalık Karma Alıştırma";
const reviewTitle = "Hatalı Soruları Tekrar Et";
const exerciseTitles = {
  fill: "Boşluk Doldurma",
  build: "Cümle Kurma",
  type: "Yazma Pratiği",
};

function shuffled<T>(values: T[]) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function GrammarList({
  lessons,
  state,
  activeLevel,
  start,
}: {
  lessons: Lesson[];
  state: State;
  activeLevel: string;
  start: (round: GrammarRound) => void;
}) {
  const search = useFilter("Ders veya konu ara");
  const [scopedMix, setScopedMix] = useState(true);
  const { grammar } = state;
  const completed = lessons.filter(
    ({ id }) => grammar.lessons[id]?.completions > 0,
  ).length;
  const pending = lessons.flatMap((lesson) =>
    lesson.exercises.flatMap((exercise) => {
      const mistake = grammar.mistakes[exercise.id];
      return mistake && mistake.streak < masteryTarget
        ? [{ lesson, exercise }]
        : [];
    }),
  );
  const scopeLabel = effectiveScopeLabel(state.lang, activeLevel, false);
  const scopedLessons = scopeLessonsForLevel(state.lang, activeLevel, lessons);

  function startMix() {
    const pool = scopedMix && scopedLessons.length ? scopedLessons : lessons;
    const picked: Turn[] = [];
    const used = new Set<string>();
    const order = shuffled(pool);
    // Pick 1 exercise per lesson first, then fill up to 10 from the same scoped lessons.
    for (let pass = 0; picked.length < 10 && pass < 4; pass++) {
      for (const [index, lesson] of order.entries()) {
        if (picked.length >= 10) break;
        const exercise =
          lesson.exercises[(index + pass) % lesson.exercises.length];
        if (!exercise || used.has(exercise.id)) continue;
        used.add(exercise.id);
        picked.push({ lesson, exercise });
      }
    }
    start({ kind: "mix", title: mixedTitle, turns: picked });
  }
  return (
    <section className="grammar-list" aria-label="Dil bilgisi dersleri">
      <div className="grammar-overview panel">
        <div className="row">
          <strong>
            {completed} / {lessons.length} ders tamamlandı
          </strong>
          <BookOpen size={20} aria-hidden="true" />
        </div>
        <progress
          aria-label="Tamamlanan dersler"
          max={lessons.length}
          value={completed}
        />
        <div
          className="scope-toggle-row"
          role="group"
          aria-label="Karma alıştırma seviye kapsamı"
        >
          <button
            type="button"
            className="audio-button"
            aria-pressed={scopedMix}
            onClick={() => setScopedMix(true)}
          >
            Aktif seviye ({scopeLabel})
          </button>
          <button
            type="button"
            className="audio-button"
            aria-pressed={!scopedMix}
            onClick={() => setScopedMix(false)}
          >
            Tüm seviyeler
          </button>
        </div>
        <button className="primary" onClick={startMix}>
          <Clock3 size={20} /> {mixedTitle}
        </button>
        <button
          className="grammar-secondary"
          disabled={!pending.length}
          onClick={() =>
            start({ kind: "review", title: reviewTitle, turns: pending })
          }
        >
          <RotateCcw size={19} /> {reviewTitle} <span>{pending.length}</span>
        </button>
        {pending.length > 0 && (
          <small className="grammar-review-help">
            Bir soru, art arda iki doğru cevaptan sonra listeden çıkar.
          </small>
        )}
      </div>
      {search.bar}
      <ol className="grammar-lessons">
        {lessons.map((lesson, index) => {
          const level = lessonLevel(state.lang, lesson.id);
          if (
            !search.matches(
              lesson.title,
              lesson.id,
              level,
              lesson.formula,
              lesson.explanation,
            )
          )
            return null;
          const progress = grammar.lessons[lesson.id];
          return (
            <li key={lesson.id}>
              <button
                className="deck panel"
                onClick={() =>
                  start({
                    kind: "lesson",
                    title: lesson.title,
                    turns: lesson.exercises.map((exercise) => ({
                      lesson,
                      exercise,
                    })),
                  })
                }
              >
                <i aria-hidden="true">{index + 1}</i>
                <div>
                  <strong>{lesson.title}</strong>
                  <small>
                    {level}
                    {progress
                      ? ` · %${Math.round((progress.correct / progress.attempts) * 100)} doğruluk`
                      : ""}
                  </small>
                  {progress?.completions > 0 && (
                    <span className="grammar-badge">Tamamlandı</span>
                  )}
                </div>
                <ChevronRight size={19} />
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Reading({
  value,
  settings,
}: {
  value: GrammarText;
  settings: Settings;
}) {
  const { text, furigana, romaji } = value;
  return (
    <span className="grammar-reading">
      {settings.furigana && furigana && furigana !== text && (
        <small lang="ja">{furigana}</small>
      )}
      <span lang={settings.lang === "jp" ? "ja" : "en"}>{text}</span>
      {settings.romaji && romaji && <small lang="ja-Latn">{romaji}</small>}
    </span>
  );
}

function joinText(parts: GrammarText[], separator: string): GrammarText {
  return {
    text: parts.map(({ text }) => text).join(separator),
    furigana: parts.every((part) => part.furigana)
      ? parts.map((part) => part.furigana).join("")
      : undefined,
    romaji: parts.every((part) => part.romaji)
      ? parts.map((part) => part.romaji).join(" ")
      : undefined,
  };
}

function solution(exercise: Exercise, settings: Settings): GrammarText {
  if (exercise.type === "type") return exercise.answer;
  if (exercise.type === "build") {
    return joinText(
      exercise.order.map((id) => exercise.chips[id]),
      settings.lang === "jp" ? "" : " ",
    );
  }
  const option = exercise.options[exercise.answer];
  const { sentence } = exercise;
  return {
    text: sentence.text.replace("___", option.text),
    furigana: sentence.furigana?.replace("___", option.furigana ?? option.text),
    romaji: sentence.romaji?.replace("___", option.romaji ?? option.text),
  };
}

export function GrammarSession({
  round,
  state,
  change,
  close,
  guided = false,
  onAdvance,
  nextTitle,
}: {
  round: GrammarRound;
  state: State;
  change: Change;
  close: () => void;
  guided?: boolean;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const [turns, setTurns] = useDraft<Turn[]>("gr-turns", round.turns);
  const [intro, setIntro] = useDraft("intro", round.kind === "lesson");
  const [index, setIndex] = useDraft("index", 0);
  const [score, setScore] = useDraft("score", 0);
  const [attempt, setAttempt] = useDraft("gr-attempt", 0);
  const [baseCorrect, setBaseCorrect] = useDraft("gr-base-correct", 0);
  const [initialTotal] = useDraft("gr-initial-total", round.turns.length);
  const [missedTurns, setMissedTurns] = useDraft<Turn[]>("gr-missed", []);
  const turn = turns[index];
  const threshold = round.kind === "mix" ? EXAM_PASS_PCT : LESSON_PASS_PCT;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [intro, index, attempt]);

  if (!turn) {
    const effectiveCorrect = baseCorrect + score;
    const totalTarget = initialTotal || turns.length;
    const accuracy = calcAccuracy(effectiveCorrect, totalTarget);
    const passed = !guided || isPassed(effectiveCorrect, totalTarget, threshold);

    if (guided && !passed) {
      const retryPool = missedTurns.length ? missedTurns : round.turns;
      return (
        <section className="session items-center justify-center text-center retry-threshold-screen">
          <RotateCcw size={64} color="var(--retry)" />
          <h1 ref={heading} tabIndex={-1}>
            Neredeyse oldu! Bir tur daha pekiştirelim
          </h1>
          <p>
            {effectiveCorrect} / {totalTarget} doğru · %{accuracy} doğruluk.
            Kilidi açmak için en az %{threshold} gerekiyor.
          </p>
          <button
            className="primary"
            onClick={() => {
              setTurns(retryPool);
              setBaseCorrect(effectiveCorrect);
              setMissedTurns([]);
              setScore(0);
              setIndex(0);
              setAttempt(attempt + 1);
            }}
          >
            Takıldıklarını Tekrar Dene <RotateCcw size={18} />
          </button>
          <button className="audio-button" onClick={close}>
            Yola Dön
          </button>
        </section>
      );
    }

    return (
      <section className="session items-center justify-center text-center">
        <Canvas3D burst />
        <CheckCircle2 size={64} color="var(--accent)" />
        <h1 ref={heading} tabIndex={-1}>
          {round.kind === "lesson"
            ? "Ders tamamlandı!"
            : "Alıştırma tamamlandı!"}
        </h1>
        <p>
          {effectiveCorrect} / {totalTarget} doğru · %{accuracy} doğruluk
        </p>
        {nextTitle && <p className="next-step-hint">Sırada: {nextTitle}</p>}
        {onAdvance ? (
          <>
            <button className="primary" onClick={onAdvance}>
              Sıradaki Adıma Geç <ArrowRight size={20} />
            </button>
            <button className="audio-button" onClick={close}>
              Yola Dön
            </button>
          </>
        ) : (
          <button className="primary" onClick={close}>
            {guided ? "Yola Dön" : "Derslere dön"} <ArrowRight size={20} />
          </button>
        )}
      </section>
    );
  }

  const { lesson, exercise } = turn;
  async function record(correct: boolean) {
    const isLast = index === turns.length - 1;
    const finalCorrect = baseCorrect + score + Number(correct);
    const totalTarget = initialTotal || turns.length;
    const passed = !guided || isPassed(finalCorrect, totalTarget, threshold);
    const completed = round.kind === "lesson" && isLast && (!guided || passed);
    if (
      !(await change(
        (current) => ({
          ...current,
          grammar: recordAnswer(
            current.grammar,
            lesson.id,
            exercise.id,
            correct,
            completed,
          ),
          activity: recordActivity(current.activity, state.lang),
        }),
        isLast && passed,
        attempt * 1000 + index,
      ))
    )
      return false;
    if (correct) {
      setScore((score) => score + 1);
    } else {
      setMissedTurns((prev) =>
        prev.some((t) => t.exercise.id === exercise.id) ? prev : [...prev, turn],
      );
    }
    return true;
  }
  return (
    <section className={"session grammar-session" + (intro ? "" : " study")}>
      <div className="row grammar-session-bar">
        <button
          className="square"
          aria-label={guided ? "Yola dön" : "Dil bilgisi derslerine dön"}
          onClick={close}
        >
          <X />
        </button>
        <strong>{round.title}</strong>
        {!intro && (
          <span>
            {index + 1} / {turns.length}
          </span>
        )}
      </div>
      <SilentToggle {...{ state, change }} />
      {!intro && (
        <progress
          aria-label="Alıştırma ilerlemesi"
          max={turns.length}
          value={index}
        />
      )}
      {state.lang === "jp" && <Options state={state} change={change} />}
      {intro ? (
        <>
          <article className="panel grammar-intro">
            <h1 ref={heading} tabIndex={-1}>
              Konu anlatımı
            </h1>
            <p>{lesson.explanation}</p>
            <div className="grammar-formula">
              {lesson.formula}
              {state.romaji && lesson.formulaRomaji && (
                <small>{lesson.formulaRomaji}</small>
              )}
            </div>
            {state.lang === "jp" && (
              <p className="tr-parallel-note">
                <b>Türkçe ek mantığı:</b> Japoncada tıpkı Türkçedeki gibi
                edatlar kelimenin <i>sonuna</i> eklenir ve yüklem cümlenin
                sonunda yer alır.
              </p>
            )}
            <h2>Örnekler</h2>
            <ul>
              {lesson.examples.map((example) => (
                <li key={example.text}>
                  <Reading value={example} settings={state} />
                  <small>{example.translation}</small>
                  <ListenButton text={example.text} lang={state.lang} />
                </li>
              ))}
            </ul>
          </article>
          <button
            className="primary grammar-start"
            onClick={() => setIntro(false)}
          >
            Alıştırmaya Başla <ArrowRight size={20} />
          </button>
        </>
      ) : (
        <Question
          key={`${attempt}:${exercise.id}`}
          {...{ exercise, state, record, heading }}
          attempt={attempt}
          next={() => setIndex((index) => index + 1)}
          last={index === turns.length - 1}
          context={round.kind !== "lesson" ? lesson.title : undefined}
        />
      )}
    </section>
  );
}

function Question({
  exercise,
  state,
  record,
  next,
  heading,
  context,
  last,
  attempt,
}: {
  exercise: Exercise;
  state: State;
  record: (correct: boolean) => Promise<boolean>;
  next: () => void;
  heading: RefObject<HTMLHeadingElement | null>;
  context?: string;
  last: boolean;
  attempt: number;
}) {
  const keyPrefix = attempt > 0 ? `${attempt}:` : "";
  const [placed, place] = useDraft<number[]>(
    keyPrefix + exercise.id + "placed",
    [],
  );
  const [typed, type] = useDraft(keyPrefix + exercise.id + "typed", "");
  const [result, setResult] = useDraft<
    { correct: boolean; choice?: number } | undefined
  >(keyPrefix + exercise.id + "result", undefined);
  const [order] = useDraft(keyPrefix + exercise.id + "options", () =>
    shuffled([0, 1, 2, 3]),
  );
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const nextButton = useRef<HTMLButtonElement>(null);
  const locked = saving || !!result;
  useEffect(() => {
    if (result) nextButton.current?.focus({ preventScroll: true });
  }, [result]);

  async function submit(correct: boolean, choice?: number) {
    if (submitting.current || result) return;
    triggerHaptic(correct ? "correct" : "incorrect", state.haptics);
    playSfx(correct ? "correct" : "incorrect", {
      enabled: state.sfx,
      silent: state.audio.silent,
    });
    submitting.current = true;
    setSaving(true);
    try {
      if (await record(correct)) setResult({ correct, choice });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const shell = input.current?.closest<HTMLElement>(".study");
    if (!shell || !viewport) return;
    const syncViewport = () => {
      shell.style.setProperty("--visible-height", viewport.height + "px");
      shell.style.setProperty("--visible-top", viewport.offsetTop + "px");
    };
    syncViewport();
    viewport.addEventListener("resize", syncViewport);
    viewport.addEventListener("scroll", syncViewport);
    return () => {
      viewport.removeEventListener("resize", syncViewport);
      viewport.removeEventListener("scroll", syncViewport);
      shell.style.removeProperty("--visible-height");
      shell.style.removeProperty("--visible-top");
    };
  }, [result]);
  let actions: ReactNode;
  let controls: ReactNode;
  if (exercise.type === "fill") {
    actions = (
      <div className="grammar-choices">
        {order.map((index) => (
          <button
            key={index}
            disabled={locked}
            onClick={() => submit(index === exercise.answer, index)}
          >
            <Reading value={exercise.options[index]} settings={state} />
          </button>
        ))}
      </div>
    );
  } else if (exercise.type === "build") {
    actions = (
      <div className="grammar-actions">
        <button
          className="grammar-secondary"
          disabled={locked || !placed.length}
          onClick={() => place([])}
        >
          Temizle
        </button>
        <button
          className="primary"
          disabled={locked || placed.length < exercise.order.length}
          onClick={() => submit(isBuiltAnswer(exercise, placed))}
        >
          Kontrol Et
        </button>
      </div>
    );
    controls = (
      <div className="grammar-build">
        <div className="grammar-built" role="group" aria-label="Kurulan cümle">
          {placed.length === 0 && <small>Sözcükleri sırayla seç.</small>}
          {placed.map((id) => (
            <button
              key={id}
              disabled={locked}
              onClick={() => place(placed.filter((chip) => chip !== id))}
            >
              <Reading value={exercise.chips[id]} settings={state} />
            </button>
          ))}
        </div>
        <div className="grammar-bank" role="group" aria-label="Sözcükler">
          {exercise.chips.map((chip, index) => (
            <button
              key={index}
              hidden={placed.includes(index)}
              disabled={locked || placed.includes(index)}
              onClick={() => place([...placed, index])}
            >
              <Reading value={chip} settings={state} />
            </button>
          ))}
        </div>
      </div>
    );
  } else {
    actions = (
      <form
        className="grammar-typing"
        onSubmit={(event) => {
          event.preventDefault();
          if (typed.trim())
            void submit(isTypedAnswer(exercise, typed, state.lang));
        }}
      >
        <label htmlFor="grammar-answer">Cevabın</label>
        <textarea
          ref={input}
          rows={2}
          onKeyDown={(e) => {
            if (
              e.key !== "Enter" ||
              e.nativeEvent.isComposing ||
              e.nativeEvent.keyCode === 229
            )
              return;
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }}
          id="grammar-answer"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          value={typed}
          readOnly={locked}
          onChange={(event) => type(event.target.value)}
        />
        {state.lang === "jp" && (
          <small>Kana, kanji veya romaji kullanabilirsin.</small>
        )}
        <button
          type="submit"
          // Keep the keyboard and dock still between touch-down and click.
          onMouseDown={(event) => {
            if (document.activeElement === input.current)
              event.preventDefault();
          }}
          className="primary"
          disabled={locked || !typed.trim()}
        >
          Kontrol Et
        </button>
      </form>
    );
  }

  let answeredView: ReactNode;
  if (result) {
    if (exercise.type === "fill") {
      answeredView = (
        <div className="grammar-choices">
          {order.map((index) => {
            const mark =
              index === exercise.answer
                ? "correct"
                : !result.correct && index === result.choice
                  ? "incorrect"
                  : undefined;
            return (
              <button key={index} disabled data-mark={mark}>
                <Reading value={exercise.options[index]} settings={state} />
                {mark && (
                  <span className="feedback-badge" aria-hidden="true">
                    {mark === "correct" ? "✓" : "✕"}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      );
    } else if (exercise.type === "build") {
      const mark = result.correct ? "correct" : "incorrect";
      answeredView = (
        <div
          className="grammar-built"
          role="group"
          aria-label="Kurulan cümle"
          data-mark={mark}
        >
          {placed.map((id) => (
            <button key={id} disabled>
              <Reading value={exercise.chips[id]} settings={state} />
            </button>
          ))}
          <span
            className="feedback-badge grammar-built-badge"
            aria-hidden="true"
          >
            {result.correct ? "✓" : "✕"}
          </span>
        </div>
      );
    } else {
      const mark = result.correct ? "correct" : "incorrect";
      answeredView = (
        <div className="grammar-typed-box" data-mark={mark}>
          <span>{typed}</span>
          <span className="feedback-badge" aria-hidden="true">
            {result.correct ? "✓" : "✕"}
          </span>
        </div>
      );
    }
  }

  return (
    <>
      <div className="study-content" key={String(!!result)}>
        <div
          className="panel grammar-question"
          data-feedback={
            result ? (result.correct ? "correct" : "incorrect") : undefined
          }
        >
          {context && <small>{context}</small>}
          <h1 ref={heading} tabIndex={-1}>
            {exerciseTitles[exercise.type]}
          </h1>
          <p>{exercise.prompt}</p>
          {exercise.type === "fill" && (
            <>
              <Reading value={exercise.sentence} settings={state} />
              {!result && (
                <div className="grammar-listen-row">
                  <ListenButton
                    text={exercise.sentence.text.replace(
                      /___+/g,
                      state.lang === "jp" ? "、" : " ... ",
                    )}
                    lang={state.lang}
                    label="Cümleyi Dinle"
                    description="Soru cümlesini dinle"
                  />
                </div>
              )}
            </>
          )}
        </div>
        <div className="grammar-controls">
          {!result && controls}
          {answeredView}
          <div aria-live="polite" aria-atomic="true">
            {result && (
              <div
                className="panel grammar-feedback"
                data-mark={result.correct ? "correct" : "incorrect"}
              >
                <span className="feedback-banner-head">
                  <span className="feedback-icon" aria-hidden="true">
                    {result.correct ? "✓" : "✕"}
                  </span>
                  <strong>{result.correct ? "Doğru!" : "Bu kez olmadı."}</strong>
                </span>
                {!result.correct &&
                  exercise.type === "fill" &&
                  result.choice !== undefined && (
                    <p>Seçimin · {exercise.options[result.choice].text}</p>
                  )}
                {result.correct && <p>{solution(exercise, state).text}</p>}
                {!result.correct && (
                  <Reading value={solution(exercise, state)} settings={state} />
                )}
                <p>{exercise.feedback}</p>
                <div className="grammar-listen-row">
                  <ListenButton
                    text={solution(exercise, state).text}
                    lang={state.lang}
                    label="Doğru Cümleyi Dinle"
                    description="Doğru cümleyi dinle"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="dock grammar-dock">
        {!result && actions}
        {result && (
          <button ref={nextButton} className="primary" onClick={next}>
            {last ? "Sonucu Gör" : "Devam Et"} <ArrowRight size={20} />
          </button>
        )}
      </div>
    </>
  );
}
