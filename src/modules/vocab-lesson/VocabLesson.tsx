import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Eraser,
  Eye,
  EyeOff,
  PenTool,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { Canvas3D } from "../../components/Canvas3D";
import {
  MiniTraceCanvas,
  type TraceStroke,
} from "../../components/MiniTraceCanvas";
import { VoiceMirror } from "../../components/VoiceMirror";
import type { Card, WritingCharacter } from "../../data";
import type { Change, State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { useDraft, type VocabLessonPayload } from "../../engine/session";
import { playSfx } from "../../engine/sfx";
import { day, review } from "../../engine/srs";
import {
  calcAccuracy,
  isPassed,
  LESSON_PASS_PCT,
} from "../../engine/thresholds";
import { stopSpeech } from "../../engine/tts";
import { buildCloze, type ClozeMatch } from "../flashcards/Session";
import { ListenButton, SilentToggle } from "../practice/Audio";

type VocabStep =
  | {
      kind: "teach";
      batchIndex: number;
      posInBatch: number;
      batchSize: number;
      card: Card;
      matchedKanji?: WritingCharacter;
    }
  | {
      kind: "practice";
      batchIndex: number;
      card: Card;
      mode: "meaning" | "cloze" | "reverse";
      options: string[];
      answer: number;
      cloze?: { before: string; match: string; after: string };
      requeued?: boolean;
    }
  | {
      kind: "kanji-teach";
      kanjiIndex: number;
      kanjiTotal: number;
      kanji: WritingCharacter;
    }
  | {
      kind: "kanji-trace";
      kanji: WritingCharacter;
    };

function partitionBatches<T>(items: T[]): T[][] {
  if (items.length <= 4) return items.length ? [items] : [];
  const batches: T[][] = [];
  let i = 0;
  while (i < items.length) {
    const remaining = items.length - i;
    if (remaining === 5) {
      batches.push(items.slice(i, i + 3));
      batches.push(items.slice(i + 3, i + 5));
      break;
    }
    if (remaining === 6) {
      batches.push(items.slice(i, i + 3));
      batches.push(items.slice(i + 3, i + 6));
      break;
    }
    const size = remaining <= 4 ? remaining : remaining === 7 ? 4 : 3;
    batches.push(items.slice(i, i + size));
    i += size;
  }
  return batches;
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.abs(seed * 37 + i * 19 + 7) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function normalizeOptionKey(
  text: string,
  locale: "en" | "tr" = "en",
): string {
  const nfkc = text.normalize("NFKC");
  const lower =
    locale === "tr" ? nfkc.toLocaleLowerCase("tr") : nfkc.toLowerCase();
  return lower.replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();
}

function formatClozeDistractor(raw: string, cloze: ClozeMatch): string {
  let s = raw.trim();
  if (!/[?!.]$/.test(cloze.match)) {
    s = s.replace(/[?!.]+$/, "").trim();
  }
  if (!s) return s;
  const atSentenceStart =
    cloze.before.trim().length === 0 || /[.!?]\s*$/.test(cloze.before);
  if (!atSentenceStart && /^[a-z]/.test(cloze.match)) {
    if (!/^I(?:\s|['’]|$)/.test(s) && /^[A-Z]/.test(s)) {
      s = s[0].toLowerCase() + s.slice(1);
    }
  } else if (atSentenceStart && /^[A-Z]/.test(cloze.match) && /^[a-z]/.test(s)) {
    s = s[0].toUpperCase() + s.slice(1);
  }
  return s;
}

function pickOptions(
  correct: string,
  candidates: string[],
  seed: number,
  locale: "en" | "tr" = "en",
  extraExcludedKeys: string[] = [],
): { options: string[]; answer: number } {
  const seen = new Set<string>([
    normalizeOptionKey(correct, locale),
    ...extraExcludedKeys,
  ]);
  const distractors: string[] = [];
  for (const item of candidates) {
    if (!item) continue;
    const key = normalizeOptionKey(item, locale);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    distractors.push(item);
    if (distractors.length === 3) break;
  }
  const options = deterministicShuffle([correct, ...distractors], seed);
  return { options, answer: options.indexOf(correct) };
}

export function buildVocabSteps(
  payload: VocabLessonPayload,
  fallbackCards: Card[],
  jp: boolean,
): VocabStep[] {
  const steps: VocabStep[] = [];
  const kanjiList = payload.kanji ?? [];
  const batches = partitionBatches(payload.cards);
  const allPool = [...payload.cards, ...fallbackCards].filter((c) =>
    Boolean(c.meaning?.trim()),
  );

  batches.forEach((batch, batchIndex) => {
    // Stage 1: Teach 3–4 items in this mini-batch first!
    batch.forEach((card, posInBatch) => {
      const matchedKanji = jp
        ? kanjiList.find((k) => card.front.includes(k.character))
        : undefined;
      steps.push({
        kind: "teach",
        batchIndex,
        posInBatch,
        batchSize: batch.length,
        card,
        matchedKanji,
      });
    });

    // Stage 2: Immediately practice ONLY those 3–4 items!
    const taughtUpToBatch = batches.slice(0, batchIndex + 1).flat();
    batch.forEach((card, idx) => {
      const seed = batchIndex * 41 + idx * 13 + 5;
      const cloze = !jp ? buildCloze(card.front, card.example) : null;
      const distractorCards = [
        ...batch,
        ...taughtUpToBatch,
        ...allPool,
      ].filter((c) => c.id !== card.id);

      if (!jp && cloze && idx % 2 === 1) {
        const { options, answer } = pickOptions(
          cloze.match,
          distractorCards.map((c) => formatClozeDistractor(c.front, cloze)),
          seed,
          "en",
          [normalizeOptionKey(card.front, "en")],
        );
        steps.push({
          kind: "practice",
          batchIndex,
          card,
          mode: "cloze",
          options,
          answer,
          cloze,
        });
      } else if (idx % 3 === 2 && card.meaning) {
        const { options, answer } = pickOptions(
          card.front,
          distractorCards.map((c) => c.front),
          seed,
          "en",
        );
        steps.push({
          kind: "practice",
          batchIndex,
          card,
          mode: "reverse",
          options,
          answer,
        });
      } else {
        const meaning = card.meaning ?? card.translation;
        const { options, answer } = pickOptions(
          meaning,
          distractorCards.map((c) => c.meaning ?? c.translation),
          seed,
          "tr",
        );
        steps.push({
          kind: "practice",
          batchIndex,
          card,
          mode: "meaning",
          options,
          answer,
        });
      }
    });
  });

  // Optional JP Kanji Teach + Trace finale (featured Kanji for this unit)
  if (jp && kanjiList.length > 0) {
    const featured = kanjiList.slice(0, 2);
    featured.forEach((kanji, kanjiIndex) => {
      steps.push({
        kind: "kanji-teach",
        kanjiIndex,
        kanjiTotal: featured.length,
        kanji,
      });
      steps.push({
        kind: "kanji-trace",
        kanji,
      });
    });
  }

  return steps;
}

export function VocabLesson({
  payload,
  fallbackCards,
  state,
  change,
  close,
  onAdvance,
  nextTitle,
}: {
  payload: VocabLessonPayload;
  fallbackCards: Card[];
  state: State;
  change: Change;
  close: () => void;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const jp = state.lang === "jp";
  const initialSteps = useMemo(
    () => buildVocabSteps(payload, fallbackCards, jp),
    [payload, fallbackCards, jp],
  );
  const initialPracticeCount = useMemo(
    () => initialSteps.filter((s) => s.kind === "practice").length,
    [initialSteps],
  );
  const [steps, setSteps] = useDraft<VocabStep[]>("vl-steps", initialSteps);
  const [index, setIndex] = useDraft("vl-index", 0);
  const [choice, setChoice] = useDraft<number | null>("vl-choice", null);
  const [frontHint, setFrontHint] = useState(false);
  const [countedIds, setCountedIds] = useDraft<string[]>("vl-counted", []);
  const [correctCount, setCorrectCount] = useDraft("vl-correct", 0);
  const [quizCount, setQuizCount] = useDraft("vl-quiz", 0);
  const [attempt, setAttempt] = useDraft("vl-attempt", 0);
  const [baseCorrect, setBaseCorrect] = useDraft("vl-base-correct", 0);
  const [initialTotal] = useDraft("vl-initial-total", initialPracticeCount);
  const [missedSteps, setMissedSteps] = useDraft<VocabStep[]>("vl-missed", []);
  const [missedCardIds, setMissedCardIds] = useDraft<string[]>(
    "vl-missed-ids",
    [],
  );
  const [strokes, setStrokes] = useState<TraceStroke[]>([]);
  const [saving, setSaving] = useState(false);

  const step = steps[index];

  useEffect(() => {
    setFrontHint(false);
    setStrokes([]);
    return () => stopSpeech();
  }, [index, attempt]);

  if (!step) {
    const effectiveCorrect = baseCorrect + correctCount;
    const totalTarget = initialTotal || quizCount;
    const accuracy = calcAccuracy(effectiveCorrect, totalTarget);
    const passed = isPassed(effectiveCorrect, totalTarget, LESSON_PASS_PCT);

    if (!passed) {
      const retryPool = missedSteps.length
        ? missedSteps
        : initialSteps.filter((s) => s.kind === "practice");
      return (
        <section className="session items-center justify-center text-center retry-threshold-screen">
          <RotateCcw size={64} color="var(--retry)" />
          <h1>Neredeyse oldu! Bir tur daha pekiştirelim</h1>
          <p>
            %{accuracy} doğruluk ({effectiveCorrect} / {totalTarget}). Sıradaki
            adımı açmak için en az %{LESSON_PASS_PCT} gerekiyor — takıldığın{" "}
            {retryPool.length} soruyu şimdi hızlıca tekrar dene.
          </p>
          <button
            className="primary"
            onClick={() => {
              setSteps(retryPool.map((s) => ({ ...s, requeued: false })));
              setBaseCorrect(effectiveCorrect);
              setCorrectCount(0);
              setQuizCount(0);
              setMissedSteps([]);
              setChoice(null);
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
        <CheckCircle2 size={68} color="var(--ok)" />
        <h1>Ders tamamlandı!</h1>
        <p>
          {payload.cards.length} yeni {jp ? "kelime" : "kalıp"} öğrendin ve
          pekiştirdin (%{accuracy} doğruluk).
        </p>
        {nextTitle && (
          <p className="next-step-hint">Kilidi açılan adım: {nextTitle}</p>
        )}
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
            Yola Dön <ArrowRight size={20} />
          </button>
        )}
      </section>
    );
  }

  async function answerPractice(optionIndex: number) {
    if (step.kind !== "practice" || choice !== null || saving) return;
    const isCorrect = optionIndex === step.answer;
    triggerHaptic(isCorrect ? "correct" : "incorrect", state.haptics);
    playSfx(isCorrect ? "correct" : "incorrect", {
      enabled: state.sfx,
      silent: state.audio.silent,
    });

    const card = step.card;
    const shouldCount = !countedIds.includes(card.id);
    const nextSteps = [...steps];
    const nextMissedSteps = [...missedSteps];
    const nextMissedCardIds = [...missedCardIds];

    if (!isCorrect && !step.requeued) {
      if (
        !nextMissedSteps.some(
          (m) =>
            m.kind === "practice" &&
            m.card.id === card.id &&
            m.mode === step.mode,
        )
      ) {
        nextMissedSteps.push({ ...step, requeued: false });
      }
      if (!nextMissedCardIds.includes(card.id)) {
        nextMissedCardIds.push(card.id);
      }
      // Re-queue missed item at the end of the current mini-batch
      let insertAt = index + 1;
      while (insertAt < nextSteps.length) {
        const candidate = nextSteps[insertAt];
        if (
          candidate.kind === "practice" &&
          candidate.batchIndex === step.batchIndex
        ) {
          insertAt++;
        } else {
          break;
        }
      }
      nextSteps.splice(insertAt, 0, { ...step, requeued: true });
    }

    const wasMissedThisRun =
      !isCorrect || nextMissedCardIds.includes(card.id);

    setSaving(true);
    const now = Date.now();
    const todayKey = day();
    const ok = await change(
      (current) => {
        const prev = current.progress[card.id];
        let nextSchedule;
        if (!isCorrect) {
          nextSchedule = { ...review(prev, 1, now), due: now };
        } else if (step.requeued && wasMissedThisRun) {
          // Keep missed card in "Takıldığın kartlar" & due queue until recalled in Tekrar!
          nextSchedule = {
            ...(prev ?? review(undefined, 1, now)),
            reps: 0,
            interval: 0,
            due: now,
          };
        } else {
          nextSchedule = review(prev, 4, now);
        }
        return {
          ...current,
          progress: {
            ...current.progress,
            [card.id]: nextSchedule,
          },
          activity: shouldCount
            ? recordActivity(current.activity, state.lang, todayKey)
            : current.activity,
          history: shouldCount
            ? recordActivity(current.history, state.lang, todayKey)
            : current.history,
        };
      },
      false,
      attempt * 1000 + index,
    );
    setSaving(false);
    if (!ok) return;

    setSteps(nextSteps);
    setMissedSteps(nextMissedSteps);
    setMissedCardIds(nextMissedCardIds);
    setChoice(optionIndex);
    if (!step.requeued) {
      setQuizCount((n) => n + 1);
      if (isCorrect) setCorrectCount((n) => n + 1);
    }
    if (shouldCount) setCountedIds([...countedIds, card.id]);
  }

  async function advanceStep(tracedKanji?: string) {
    stopSpeech();
    const isLast = index + 1 >= steps.length;
    if (tracedKanji || isLast) {
      const effectiveCorrect = baseCorrect + correctCount;
      const totalTarget = initialTotal || quizCount;
      const passed =
        !isLast || isPassed(effectiveCorrect, totalTarget, LESSON_PASS_PCT);
      setSaving(true);
      const saved = await change(
        (current) => {
          const writing = tracedKanji
            ? {
                ...current.writing,
                [tracedKanji]: {
                  attempts: (current.writing[tracedKanji]?.attempts ?? 0) + 1,
                  mastered: true,
                },
              }
            : current.writing;
          return {
            ...current,
            writing,
            activity: tracedKanji
              ? recordActivity(current.activity, state.lang)
              : current.activity,
          };
        },
        isLast && passed,
        isLast ? attempt * 1000 + 999 : undefined,
      );
      setSaving(false);
      if (!saved) return;
    }
    setChoice(null);
    setStrokes([]);
    setIndex(index + 1);
  }

  const stageBadge =
    step.kind === "teach"
      ? `ÖĞREN · ${jp ? "Yeni Kelime" : "Yeni Kalıp"} (${step.posInBatch + 1}/${step.batchSize})`
      : step.kind === "kanji-teach"
        ? `ÖĞREN · Kanji (${step.kanjiIndex + 1}/${step.kanjiTotal})`
        : step.kind === "kanji-trace"
          ? "PEKİŞTİR · Kanji Çizimi"
          : step.mode === "cloze"
            ? "PEKİŞTİR · Boşluğu Doldur"
            : step.requeued
              ? "PEKİŞTİR · Tekrar Kontrolü"
              : "PEKİŞTİR · Hızlı Kontrol";

  const feedback =
    step.kind === "practice" && choice !== null
      ? choice === step.answer
        ? "correct"
        : "incorrect"
      : undefined;

  return (
    <section className="session study vocab-lesson-session">
      <div className="row grammar-session-bar">
        <button
          className="square"
          aria-label="Yola dön"
          disabled={saving}
          onClick={close}
        >
          <X />
        </button>
        <strong>{payload.title}</strong>
        <span>
          {index + 1} / {steps.length}
        </span>
      </div>
      <SilentToggle {...{ state, change }} />
      <progress
        aria-label="Kelime dersi ilerlemesi"
        value={index + Number(choice !== null)}
        max={steps.length}
      />

      <div className="study-content">
        {/* ================= STAGE 1: VOCAB TEACH CARD ================= */}
        {step.kind === "teach" && (
          <div className="panel teach-card vocab-teach-card" data-stage="teach">
            <span className="stage-badge" data-stage="teach">
              <Sparkles size={14} aria-hidden /> {stageBadge}
            </span>
            {jp &&
              state.furigana &&
              step.card.furigana &&
              step.card.furigana !== step.card.front && (
                <small className="teach-furigana" lang="ja">
                  {step.card.furigana}
                </small>
              )}
            <strong className="teach-word" lang={jp ? "ja" : "en"}>
              {step.card.front}
            </strong>
            {jp && state.romaji && step.card.romaji && (
              <span className="teach-romaji" lang="ja-Latn">
                {step.card.romaji}
              </span>
            )}
            <h2 className="teach-meaning">
              {step.card.meaning ?? step.card.translation}
            </h2>

            <div className="teach-audio">
              <ListenButton
                text={step.card.front}
                lang={state.lang}
                label="Telaffuzu Dinle"
              />
            </div>

            {step.matchedKanji && (
              <div className="teach-kanji-pill">
                <strong lang="ja">{step.matchedKanji.character}</strong>
                <span>
                  {step.matchedKanji.meaning} · {step.matchedKanji.strokes}{" "}
                  çizgi · On {step.matchedKanji.on} / Kun{" "}
                  {step.matchedKanji.kun}
                </span>
              </div>
            )}

            <div className="teach-example">
              <p lang={jp ? "ja" : "en"}>{step.card.example}</p>
              {jp &&
                state.furigana &&
                step.card.exampleKana &&
                step.card.exampleKana !== step.card.example && (
                  <small lang="ja">{step.card.exampleKana}</small>
                )}
              {jp && state.romaji && step.card.exampleRomaji && (
                <small lang="ja-Latn">{step.card.exampleRomaji}</small>
              )}
              <small className="teach-example-tr">{step.card.translation}</small>
              <div className="grammar-listen-row">
                <ListenButton
                  text={step.card.example}
                  lang={state.lang}
                  label="Örneği Dinle"
                />
                <VoiceMirror
                  text={step.card.example || step.card.front}
                  lang={state.lang}
                  collapsible
                  toggleLabel="Sesli Söyle"
                  haptics={state.haptics}
                  sfx={state.sfx}
                />
              </div>
            </div>

            {step.card.hint?.trim() && (
              <p className="teach-tip">
                {!jp && !step.card.id.startsWith("[")
                  ? "Yaklaşık okunuş · "
                  : ""}
                {step.card.hint}
              </p>
            )}
          </div>
        )}

        {/* ================= STAGE 2: IMMEDIATE PRACTICE ================= */}
        {step.kind === "practice" && (
          <>
            <div
              className="panel grammar-question teach-quiz-card"
              data-feedback={feedback}
            >
              <span className="stage-badge" data-stage="practice">
                {stageBadge}
              </span>
              {step.mode === "cloze" && step.cloze ? (
                <>
                  <h1>Boşluğa gelen ifadeyi seç</h1>
                  <p className="cloze-sentence" lang="en">
                    {step.cloze.before}
                    <span className="cloze-blank" aria-label="boşluk">
                      _____
                    </span>
                    {step.cloze.after}
                  </p>
                  <small className="cloze-hint">{step.card.translation}</small>
                </>
              ) : step.mode === "reverse" ? (
                <>
                  <h1>Bu anlamın karşılığını seç</h1>
                  <strong className="teach-word">
                    {step.card.meaning ?? step.card.translation}
                  </strong>
                </>
              ) : (
                <>
                  <h1>Doğru anlamı seç</h1>
                  {jp &&
                    frontHint &&
                    step.card.furigana &&
                    step.card.furigana !== step.card.front && (
                      <small lang="ja">{step.card.furigana}</small>
                    )}
                  <strong className="teach-word" lang={jp ? "ja" : "en"}>
                    {step.card.front}
                  </strong>
                  {jp && frontHint && step.card.romaji && (
                    <small lang="ja-Latn">{step.card.romaji}</small>
                  )}
                  <div className="teach-audio">
                    <ListenButton
                      text={step.card.front}
                      lang={state.lang}
                      label="Dinle"
                    />
                    {jp && (step.card.furigana || step.card.romaji) && (
                      <button
                        type="button"
                        className="audio-button"
                        aria-pressed={frontHint}
                        onClick={() => setFrontHint((v) => !v)}
                      >
                        {frontHint ? <EyeOff size={16} /> : <Eye size={16} />}
                        {frontHint ? "İpucunu Gizle" : "Okunuş İpucu"}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="grammar-choices">
              {step.options.map((opt, optIdx) => {
                const mark =
                  choice !== null
                    ? optIdx === step.answer
                      ? "correct"
                      : optIdx === choice
                        ? "incorrect"
                        : undefined
                    : undefined;
                return (
                  <button
                    key={opt + optIdx}
                    disabled={choice !== null || saving}
                    data-mark={mark}
                    lang={
                      step.mode === "meaning"
                        ? "tr"
                        : jp
                          ? "ja"
                          : "en"
                    }
                    onClick={() => void answerPractice(optIdx)}
                  >
                    <span>{opt}</span>
                    {mark && (
                      <span className="feedback-badge" aria-hidden="true">
                        {mark === "correct" ? "✓" : "✕"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {choice !== null && (
              <div
                role="status"
                className="feedback-banner"
                data-mark={feedback}
              >
                <span className="feedback-banner-head">
                  <span className="feedback-icon" aria-hidden="true">
                    {choice === step.answer ? "✓" : "✕"}
                  </span>
                  <strong>
                    {choice === step.answer
                      ? "Doğru!"
                      : `Doğrusu: ${step.options[step.answer]}`}
                  </strong>
                </span>
                <p lang={jp ? "ja" : "en"}>{step.card.example}</p>
                <small>{step.card.translation}</small>
                <div className="grammar-listen-row">
                  <ListenButton
                    text={step.card.example}
                    lang={state.lang}
                    label="Örneği Dinle"
                  />
                  <VoiceMirror
                    text={step.card.example || step.card.front}
                    lang={state.lang}
                    collapsible
                    toggleLabel="Sesli Söyle"
                    haptics={state.haptics}
                    sfx={state.sfx}
                  />
                </div>
              </div>
            )}
          </>
        )}

        {/* ================= JP KANJI TEACH ================= */}
        {step.kind === "kanji-teach" && (
          <div className="panel teach-card" data-stage="teach">
            <span className="stage-badge" data-stage="teach">
              <Sparkles size={14} aria-hidden /> {stageBadge}
            </span>
            <div className="teach-glyph" lang="ja">
              {step.kanji.character}
            </div>
            <h2 className="teach-meaning">
              {step.kanji.meaning} · {step.kanji.strokes} çizgi
            </h2>
            <p className="teach-tip">
              On okunuşu: <b lang="ja">{step.kanji.on}</b> · Kun okunuşu:{" "}
              <b lang="ja">{step.kanji.kun}</b>
            </p>
            <div className="teach-example">
              <p lang="ja">
                {step.kanji.example.text}
                {state.furigana && (step.kanji.example.reading ||
                  step.kanji.example.furigana) && (
                  <>
                    {" "}
                    (
                    {step.kanji.example.reading ??
                      step.kanji.example.furigana}
                    )
                  </>
                )}
              </p>
              {state.romaji && step.kanji.example.romaji && (
                <small lang="ja-Latn">{step.kanji.example.romaji}</small>
              )}
              <small className="teach-example-tr">
                {step.kanji.example.translation}
              </small>
              {step.kanji.example.note && (
                <small>{step.kanji.example.note}</small>
              )}
              <div className="grammar-listen-row">
                <ListenButton
                  text={step.kanji.example.text}
                  lang="jp"
                  label="Kelimeyi Dinle"
                />
              </div>
            </div>
          </div>
        )}

        {/* ================= JP KANJI TRACE ================= */}
        {step.kind === "kanji-trace" && (
          <div className="panel teach-trace-card">
            <span className="stage-badge" data-stage="practice">
              <PenTool size={14} aria-hidden /> {stageBadge}
            </span>
            <div className="row teach-trace-head">
              <h1>
                Kanji çiz: <span lang="ja">{step.kanji.character}</span>
              </h1>
              <span className="teach-romaji-pill">{step.kanji.meaning}</span>
            </div>
            <MiniTraceCanvas
              character={step.kanji.character}
              strokes={strokes}
              onChange={setStrokes}
              locked={saving}
            />
            <div className="practice-actions">
              <button
                type="button"
                className="audio-button"
                disabled={!strokes.length}
                onClick={() => setStrokes([])}
              >
                <Eraser size={16} /> Temizle
              </button>
              <button
                type="button"
                className="audio-button"
                onClick={() => void advanceStep()}
              >
                Tek elle atla
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ================= PINNED BOTTOM DOCK ================= */}
      <div className="dock grammar-dock">
        {step.kind === "teach" && (
          <button
            className="primary"
            disabled={saving}
            onClick={() => void advanceStep()}
          >
            {step.posInBatch + 1 === step.batchSize
              ? `Bu ${step.batchSize} ${jp ? "Kelimeyi" : "Kalıbı"} Pekiştir`
              : "Anladım"}{" "}
            <ArrowRight size={20} />
          </button>
        )}
        {step.kind === "kanji-teach" && (
          <button
            className="primary"
            disabled={saving}
            onClick={() => void advanceStep()}
          >
            Anladım, Çizmeye Geç <ArrowRight size={20} />
          </button>
        )}
        {step.kind === "kanji-trace" && (
          <button
            className="primary"
            disabled={saving || !strokes.length}
            onClick={() => {
              triggerHaptic("correct", state.haptics);
              playSfx("correct", {
                enabled: state.sfx,
                silent: state.audio.silent,
              });
              void advanceStep(step.kanji.character);
            }}
          >
            Çizdim, Devam Et <ArrowRight size={20} />
          </button>
        )}
        {step.kind === "practice" && choice !== null && (
          <button
            className="primary"
            disabled={saving}
            onClick={() => void advanceStep()}
          >
            {index + 1 === steps.length ? "Dersi Tamamla" : "Devam Et"}{" "}
            <ArrowRight size={20} />
          </button>
        )}
      </div>
    </section>
  );
}
