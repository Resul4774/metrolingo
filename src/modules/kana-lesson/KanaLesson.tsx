import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Eraser,
  PenTool,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { Canvas3D } from "../../components/Canvas3D";
import {
  MiniTraceCanvas,
  type TraceStroke,
} from "../../components/MiniTraceCanvas";
import {
  cumulativeTaughtChars,
  findKanaLesson,
  type KanaReadWord,
  type KanaRowLesson,
  type KanaTeachChar,
} from "../../data/curriculum/kanaRows";
import type { Change, State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { useDraft } from "../../engine/session";
import { playSfx } from "../../engine/sfx";
import { offlineVoice, speakOffline, stopSpeech } from "../../engine/tts";
import { ListenButton, SilentToggle, useAudio } from "../practice/Audio";

type KanaStep =
  | {
      kind: "teach";
      batchIndex: number;
      posInBatch: number;
      batchSize: number;
      char: KanaTeachChar;
    }
  | {
      kind: "recognize";
      batchIndex: number;
      char: KanaTeachChar;
      reverse: boolean;
      choices: string[];
      answer: string;
    }
  | {
      kind: "sound";
      batchIndex: number;
      char: KanaTeachChar;
      choices: string[];
      answer: string;
    }
  | {
      kind: "trace";
      batchIndex: number;
      char: KanaTeachChar;
    }
  | {
      kind: "word";
      wordIndex: number;
      wordCount: number;
      word: KanaReadWord;
      choices: string[];
      answer: string;
    };

function deterministicOrder<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.abs(seed * 31 + i * 17) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildChoicePool(
  target: KanaTeachChar,
  batch: KanaTeachChar[],
  priorTaught: KanaTeachChar[],
  pickField: "kana" | "romaji",
  seed: number,
): string[] {
  const answer = target[pickField];
  const seen = new Set<string>([answer]);
  const distractors: string[] = [];

  // Prioritize characters from the exact mini-batch just taught, then earlier taught characters of the same script.
  const sameScriptPrior = priorTaught.filter(
    (c) => c.kana !== target.kana && c.romaji !== target.romaji,
  );
  for (const candidate of [...batch, ...sameScriptPrior.reverse()]) {
    const val = candidate[pickField];
    if (!val || seen.has(val)) continue;
    seen.add(val);
    distractors.push(val);
    if (distractors.length === 3) break;
  }

  return deterministicOrder([answer, ...distractors], seed);
}

function buildWordDistractors(
  word: KanaReadWord,
  lessonWords: KanaReadWord[],
  taught: KanaTeachChar[],
  seed: number,
): string[] {
  const seen = new Set<string>([word.romaji]);
  const distractors: string[] = [];

  for (const other of lessonWords) {
    if (!seen.has(other.romaji)) {
      seen.add(other.romaji);
      distractors.push(other.romaji);
    }
    if (distractors.length === 3) break;
  }

  // If fewer than 3 other words exist in the lesson, build plausible romaji permutations from taught chars ONLY.
  const syllables = taught
    .map((c) => c.romaji)
    .filter((r) => /^[a-z]+$/i.test(r));
  for (let i = 0; i < syllables.length && distractors.length < 3; i++) {
    const candidate =
      syllables[(i + seed) % syllables.length] +
      syllables[(i + seed + 2) % syllables.length];
    if (!seen.has(candidate)) {
      seen.add(candidate);
      distractors.push(candidate);
    }
  }

  return deterministicOrder([word.romaji, ...distractors.slice(0, 3)], seed);
}

export function buildKanaLessonSteps(lesson: KanaRowLesson): KanaStep[] {
  const steps: KanaStep[] = [];
  const prior = cumulativeTaughtChars(lesson.id, false).filter((c) => {
    const isKata = /[\u30A0-\u30FF]/.test(c.kana);
    return lesson.script === "katakana" ? isKata : !isKata;
  });
  const taughtSoFar = [...prior];

  lesson.batches.forEach((batch, batchIndex) => {
    // Stage 1: Teach every character in this 2–3 char mini-batch first!
    batch.forEach((char, posInBatch) => {
      steps.push({
        kind: "teach",
        batchIndex,
        posInBatch,
        batchSize: batch.length,
        char,
      });
    });

    // Stage 2a: Immediate recognition ONLY on this mini-batch (using strictly taught chars!)
    batch.forEach((char, idx) => {
      const reverse = idx % 2 === 1;
      const choices = buildChoicePool(
        char,
        batch,
        taughtSoFar,
        reverse ? "kana" : "romaji",
        batchIndex * 19 + idx * 7 + 3,
      );
      steps.push({
        kind: "recognize",
        batchIndex,
        char,
        reverse,
        choices,
        answer: reverse ? char.kana : char.romaji,
      });
    });

    // Stage 2b: Sound (or silent romaji) match on 1–2 chars from this mini-batch
    const soundTargets = batch.filter((c) => c.kana !== "ー").slice(0, 2);
    soundTargets.forEach((char, idx) => {
      const choices = buildChoicePool(
        char,
        batch,
        taughtSoFar,
        "kana",
        batchIndex * 29 + idx * 11 + 5,
      );
      steps.push({
        kind: "sound",
        batchIndex,
        char,
        choices,
        answer: char.kana,
      });
    });

    // Stage 2c: Quick finger trace on 1 traceable char from this mini-batch
    const traceChar = batch.find((c) => c.traceable !== false);
    if (traceChar) {
      steps.push({
        kind: "trace",
        batchIndex,
        char: traceChar,
      });
    }

    taughtSoFar.push(...batch);
  });

  // Stage 3: Read 3–4 real Japanese words composed STRICTLY from taught characters!
  lesson.words.forEach((word, wordIndex) => {
    steps.push({
      kind: "word",
      wordIndex,
      wordCount: lesson.words.length,
      word,
      choices: buildWordDistractors(
        word,
        lesson.words,
        taughtSoFar,
        wordIndex * 13 + 7,
      ),
      answer: word.romaji,
    });
  });

  return steps;
}

const BASIC_KANA = new Set(
  "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン",
);

export function KanaLesson({
  lessonId,
  state,
  change,
  close,
  onAdvance,
  nextTitle,
}: {
  lessonId: string;
  state: State;
  change: Change;
  close: () => void;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const lesson = findKanaLesson(lessonId);
  const { settings, voices } = useAudio();
  const voiceAvailable = Boolean(
    offlineVoice(voices, "jp") && window.SpeechSynthesisUtterance,
  );
  const audioActive = !settings.silent && voiceAvailable;

  const baseSteps = useMemo(
    () => (lesson ? buildKanaLessonSteps(lesson) : []),
    [lesson],
  );
  const [index, setIndex] = useDraft("kana-index", 0);
  const [choice, setChoice] = useDraft<string>("kana-choice", "");
  const [heard, setHeard] = useDraft("kana-heard", false);
  const [correctCount, setCorrectCount] = useDraft("kana-correct", 0);
  const [quizCount, setQuizCount] = useDraft("kana-total", 0);
  const [tracedChars, setTracedChars] = useDraft<string[]>("kana-traced", []);
  const [strokes, setStrokes] = useState<TraceStroke[]>([]);
  const [saving, setSaving] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const cancelSpeech = useRef<() => void>(undefined);

  const step = baseSteps[index];

  // Auto-play pronunciation once when landing on a Teach card (unless Silent Mode is active)
  useEffect(() => {
    setStrokes([]);
    setSpeechError("");
    cancelSpeech.current?.();
    if (!step) return;
    if (step.kind === "teach" && audioActive && step.char.kana !== "ー") {
      cancelSpeech.current = speakOffline(
        step.char.kana,
        "jp",
        settings,
        () => {},
        () => {},
      );
    }
    return () => {
      cancelSpeech.current?.();
      stopSpeech();
    };
  }, [index]);

  if (!lesson) {
    return (
      <section className="session items-center justify-center text-center">
        <h1>Ders bulunamadı</h1>
        <button className="primary" onClick={close}>
          Yola Dön <ArrowRight size={20} />
        </button>
      </section>
    );
  }

  // Completed celebration screen
  if (!step) {
    const accuracy = quizCount
      ? Math.round((correctCount / quizCount) * 100)
      : 100;
    return (
      <section className="session items-center justify-center text-center kana-complete">
        <Canvas3D burst />
        <CheckCircle2 size={68} color="var(--ok)" />
        <h1>Harika! {lesson.shortLabel} tamamlandı!</h1>
        <p>
          {lesson.batches.flat().length} yeni karakter öğrendin ve{" "}
          {lesson.words.length} gerçek Japonca kelime okudun (%{accuracy}{" "}
          doğruluk).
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

  async function finishOrNext(extraTraced?: string) {
    stopSpeech();
    const nextTraced =
      extraTraced && !tracedChars.includes(extraTraced)
        ? [...tracedChars, extraTraced]
        : tracedChars;
    if (extraTraced && !tracedChars.includes(extraTraced)) {
      setTracedChars(nextTraced);
    }

    const isLast = index + 1 >= baseSteps.length;
    if (isLast) {
      setSaving(true);
      const saved = await change(
        (current) => {
          const writing = { ...current.writing };
          for (const ch of nextTraced) {
            // Only store basic Kana characters present in the backup catalog.
            if (BASIC_KANA.has(ch)) {
              const prev = writing[ch];
              writing[ch] = {
                attempts: (prev?.attempts ?? 0) + 1,
                mastered: true,
              };
            }
          }
          return {
            ...current,
            activity: recordActivity(current.activity, "jp"),
            writing,
          };
        },
        true,
        0,
      );
      setSaving(false);
      if (!saved) return;
    }

    setChoice("");
    setHeard(false);
    setStrokes([]);
    setIndex(index + 1);
  }

  function handlePick(option: string, answer: string) {
    if (choice || saving) return;
    const isCorrect = option === answer;
    triggerHaptic(isCorrect ? "correct" : "incorrect", state.haptics);
    playSfx(isCorrect ? "correct" : "incorrect", {
      enabled: state.sfx,
      silent: state.audio.silent,
    });
    setChoice(option);
    setQuizCount((n) => n + 1);
    if (isCorrect) setCorrectCount((n) => n + 1);
  }

  const stageBadge =
    step.kind === "teach"
      ? `ÖĞREN · ${step.posInBatch + 1} / ${step.batchSize}`
      : step.kind === "trace"
        ? "PEKİŞTİR · Çizim"
        : step.kind === "word"
          ? `KELİME OKU · ${step.wordIndex + 1} / ${step.wordCount}`
          : step.kind === "sound"
            ? audioActive
              ? "PEKİŞTİR · Ses Eşleştir"
              : "PEKİŞTİR · Sessiz Eşleştir"
            : "PEKİŞTİR · Tanıma";

  const feedback =
    (step.kind === "recognize" ||
      step.kind === "sound" ||
      step.kind === "word") &&
    choice
      ? choice === step.answer
        ? "correct"
        : "incorrect"
      : undefined;

  return (
    <section className="session study kana-lesson-session">
      <div className="row grammar-session-bar">
        <button
          className="square"
          aria-label="Yola dön"
          disabled={saving}
          onClick={close}
        >
          <X />
        </button>
        <strong>{lesson.shortLabel}</strong>
        <span>
          {index + 1} / {baseSteps.length}
        </span>
      </div>
      <SilentToggle {...{ state, change }} />
      <progress
        aria-label="Kana dersi ilerlemesi"
        value={index + Number(Boolean(choice))}
        max={baseSteps.length}
      />

      <div className="study-content">
        {/* ================= STAGE 1: TEACH CARD ================= */}
        {step.kind === "teach" && (
          <div className="panel teach-card" data-stage="teach">
            <span className="stage-badge" data-stage="teach">
              <Sparkles size={14} aria-hidden /> {stageBadge}
            </span>
            <div className="teach-glyph" lang="ja">
              {step.char.kana}
            </div>
            <div className="teach-romaji" lang="ja-Latn">
              {step.char.romaji}
            </div>
            <p className="teach-tip">{step.char.tipTr}</p>
            {step.char.kana !== "ー" && (
              <div className="teach-audio">
                <ListenButton
                  text={step.char.kana}
                  lang="jp"
                  label="Sesi Dinle"
                  description={`${step.char.kana} sesini dinle`}
                />
              </div>
            )}
          </div>
        )}

        {/* ================= STAGE 2a: RECOGNIZE ================= */}
        {step.kind === "recognize" && (
          <>
            <div
              className="panel grammar-question teach-quiz-card"
              data-feedback={feedback}
            >
              <span className="stage-badge" data-stage="practice">
                {stageBadge}
              </span>
              <h1>
                {step.reverse
                  ? "Bu sesin harfini seç"
                  : "Bu harfin okunuşunu seç"}
              </h1>
              <strong
                className="glyph"
                lang={step.reverse ? "ja-Latn" : "ja"}
              >
                {step.reverse ? step.char.romaji : step.char.kana}
              </strong>
            </div>
            <div className="grammar-choices">
              {step.choices.map((opt) => {
                const mark = choice
                  ? opt === step.answer
                    ? "correct"
                    : opt === choice
                      ? "incorrect"
                      : undefined
                  : undefined;
                return (
                  <button
                    key={opt}
                    disabled={Boolean(choice)}
                    data-mark={mark}
                    lang={step.reverse ? "ja" : "ja-Latn"}
                    onClick={() => handlePick(opt, step.answer)}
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
            {choice && (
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
                      : `Doğrusu: ${step.char.kana} (${step.char.romaji})`}
                  </strong>
                </span>
                <p>{step.char.tipTr}</p>
              </div>
            )}
          </>
        )}

        {/* ================= STAGE 2b: SOUND / SILENT MATCH ================= */}
        {step.kind === "sound" && (
          <>
            <div
              className="panel grammar-question teach-quiz-card"
              data-feedback={feedback}
            >
              <span className="stage-badge" data-stage="practice">
                {stageBadge}
              </span>
              <h1>
                {audioActive
                  ? "Sesi dinle ve doğru harfi seç"
                  : "Sessiz mod: okunuşa göre harfi seç"}
              </h1>
              {audioActive ? (
                <div className="teach-audio">
                  <button
                    type="button"
                    className="audio-button practice-emphasis"
                    onClick={() => {
                      setSpeechError("");
                      cancelSpeech.current = speakOffline(
                        step.char.kana,
                        "jp",
                        settings,
                        () => setHeard(true),
                        setSpeechError,
                      );
                    }}
                  >
                    <Volume2 size={18} />{" "}
                    {heard ? "Tekrar Dinle" : "Sesi Çal"}
                  </button>
                  {speechError && <small role="status">{speechError}</small>}
                </div>
              ) : (
                <div className="teach-silent-prompt">
                  <strong className="glyph" lang="ja-Latn">
                    {step.char.romaji}
                  </strong>
                  <small>{step.char.tipTr}</small>
                </div>
              )}
            </div>
            <div className="grammar-choices">
              {step.choices.map((opt) => {
                const mark = choice
                  ? opt === step.answer
                    ? "correct"
                    : opt === choice
                      ? "incorrect"
                      : undefined
                  : undefined;
                return (
                  <button
                    key={opt}
                    disabled={Boolean(choice) || (audioActive && !heard)}
                    data-mark={mark}
                    lang="ja"
                    onClick={() => handlePick(opt, step.answer)}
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
            {choice && (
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
                      ? "Süper kulak!"
                      : `Doğrusu: ${step.char.kana} (${step.char.romaji})`}
                  </strong>
                </span>
              </div>
            )}
          </>
        )}

        {/* ================= STAGE 2c: MINI TRACE ================= */}
        {step.kind === "trace" && (
          <div className="panel teach-trace-card">
            <span className="stage-badge" data-stage="practice">
              <PenTool size={14} aria-hidden /> {stageBadge}
            </span>
            <div className="row teach-trace-head">
              <h1>Parmağınla çiz: {step.char.kana}</h1>
              <span className="teach-romaji-pill" lang="ja-Latn">
                {step.char.romaji}
              </span>
            </div>
            <MiniTraceCanvas
              character={step.char.kana}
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
                onClick={() => void finishOrNext()}
              >
                Tek elle atla
              </button>
            </div>
          </div>
        )}

        {/* ================= STAGE 3: REAL WORD READING ================= */}
        {step.kind === "word" && (
          <>
            <div
              className="panel grammar-question teach-quiz-card"
              data-feedback={feedback}
            >
              <span className="stage-badge" data-stage="word">
                {stageBadge}
              </span>
              <h1>Gerçek kelimeyi oku!</h1>
              <p>
                Bu kelime yalnızca şimdiye kadar öğrendiğin harflerden oluşuyor:
              </p>
              <strong className="glyph" lang="ja">
                {step.word.kana}
              </strong>
            </div>
            <div className="grammar-choices">
              {step.choices.map((opt) => {
                const mark = choice
                  ? opt === step.answer
                    ? "correct"
                    : opt === choice
                      ? "incorrect"
                      : undefined
                  : undefined;
                return (
                  <button
                    key={opt}
                    disabled={Boolean(choice)}
                    data-mark={mark}
                    lang="ja-Latn"
                    onClick={() => handlePick(opt, step.answer)}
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
            {choice && (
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
                      ? "Harika okudun!"
                      : `Doğrusu: ${step.word.romaji}`}
                  </strong>
                </span>
                <p>
                  <strong lang="ja">{step.word.kana}</strong> ({step.word.romaji}
                  ) = <b>{step.word.meaningTr}</b>
                </p>
                <div className="grammar-listen-row">
                  <ListenButton
                    text={step.word.kana}
                    lang="jp"
                    label="Kelimeyi Dinle"
                  />
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ================= PINNED BOTTOM DOCK ================= */}
      <div className="dock grammar-dock">
        {step.kind === "teach" && (
          <button
            className="primary"
            disabled={saving}
            onClick={() => void finishOrNext()}
          >
            {step.posInBatch + 1 === step.batchSize
              ? "Pekiştirmeye Geç"
              : "Anladım, Sıradaki"}{" "}
            <ArrowRight size={20} />
          </button>
        )}
        {step.kind === "trace" && (
          <button
            className="primary"
            disabled={saving || !strokes.length}
            onClick={() => {
              triggerHaptic("correct", state.haptics);
              playSfx("correct", {
                enabled: state.sfx,
                silent: state.audio.silent,
              });
              void finishOrNext(step.char.kana);
            }}
          >
            Çizdim, Devam Et <ArrowRight size={20} />
          </button>
        )}
        {(step.kind === "recognize" ||
          step.kind === "sound" ||
          step.kind === "word") &&
          choice && (
            <button
              className="primary"
              disabled={saving}
              onClick={() => void finishOrNext()}
            >
              {index + 1 === baseSteps.length ? "Dersi Tamamla" : "Devam Et"}{" "}
              <ArrowRight size={20} />
            </button>
          )}
      </div>
    </section>
  );
}
