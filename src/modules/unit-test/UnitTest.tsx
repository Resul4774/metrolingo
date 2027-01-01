import { Canvas3D } from "../../components/Canvas3D";
import { useDraft } from "../../engine/session";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, RotateCcw, Volume2, X } from "lucide-react";
import { catalogCardSet, catalogExerciseSet } from "../../data/catalog";
import type { Change, State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { playSfx } from "../../engine/sfx";
import { review } from "../../engine/srs";
import {
  calcAccuracy,
  EXAM_PASS_PCT,
  isPassed,
} from "../../engine/thresholds";
import {
  offlineVoice,
  speakOffline,
  stopSpeech,
  type SpeechRate,
} from "../../engine/tts";
import { masteryTarget, type GrammarText } from "../grammar/model";
import { Options } from "../flashcards/Session";
import { ListenButton, SilentToggle, useAudio } from "../practice/Audio";

export type UnitTestItem =
  | {
      kind: "vocab";
      id: string;
      cardId?: string;
      front: string;
      furigana?: string;
      romaji?: string;
      meaning: string;
      example: string;
      exampleKana?: string;
      exampleRomaji?: string;
      translation: string;
      options: string[];
      answer: number;
    }
  | {
      kind: "grammar";
      id: string;
      lessonId?: string;
      exerciseId?: string;
      lessonTitle: string;
      prompt: string;
      sentence: GrammarText;
      options: GrammarText[];
      answer: number;
      feedback: string;
    }
  | {
      kind: "reading";
      id: string;
      storyTitle: string;
      evidence: GrammarText;
      promptTr: string;
      options: string[];
      answer: number;
      feedbackTr: string;
    }
  | {
      kind: "listening";
      id: string;
      cardId?: string;
      promptText: string;
      furigana?: string;
      romaji?: string;
      translation: string;
      options: string[];
      answer: number;
    };

export type UnitTestRound = {
  title: string;
  unitTitle: string;
  items: UnitTestItem[];
};

type AnswerRecord = { choice: number; correct: boolean };

const kindLabels: Record<UnitTestItem["kind"], string> = {
  vocab: "Kelime",
  grammar: "Dil Bilgisi",
  reading: "Okuma",
  listening: "Dinleme",
};

function GrammarReading({
  value,
  state,
}: {
  value: GrammarText;
  state: State;
}) {
  const { text, furigana, romaji } = value;
  return (
    <span className="grammar-reading">
      {state.furigana && furigana && furigana !== text && (
        <small lang="ja">{furigana}</small>
      )}
      <span lang={state.lang === "jp" ? "ja" : "en"}>{text}</span>
      {state.romaji && romaji && <small lang="ja-Latn">{romaji}</small>}
    </span>
  );
}

function itemAudioText(item: UnitTestItem, state: State): string {
  if (item.kind === "vocab") return item.example || item.front;
  if (item.kind === "grammar") {
    const opt = item.options[item.answer];
    return item.sentence.text.replace(/___+/g, opt?.text ?? "");
  }
  if (item.kind === "reading") return item.evidence.text;
  return item.promptText;
}

export function UnitTestSession({
  round,
  state,
  change,
  close,
  onAdvance,
  nextTitle,
}: {
  round: UnitTestRound;
  state: State;
  change: Change;
  close: () => void;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const { settings, voices } = useAudio();
  const [items, setItems] = useDraft<UnitTestItem[]>("ut-items", round.items);
  const [index, setIndex] = useDraft("ut-index", 0);
  const [answers, setAnswers] = useDraft<Record<number, AnswerRecord>>(
    "ut-answers",
    {},
  );
  const [attempt, setAttempt] = useDraft("ut-attempt", 0);
  const [baseCorrect, setBaseCorrect] = useDraft("ut-base-correct", 0);
  const [initialTotal] = useDraft("ut-initial-total", round.items.length);
  const [allResults, setAllResults] = useDraft<Record<string, boolean>>(
    "ut-all-results",
    {},
  );
  const [heard, setHeard] = useDraft<Record<number, boolean>>("ut-heard", {});
  const [revealed, setRevealed] = useDraft<Record<number, boolean>>(
    "ut-revealed",
    {},
  );
  const [speechError, setSpeechError] = useState("");
  const [saving, setSaving] = useState(false);
  const cancelSpeech = useRef<() => void>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);

  const item = items[index];
  const answer = answers[index];
  const jp = state.lang === "jp";
  const voiceReady = Boolean(
    offlineVoice(voices, state.lang) && window.SpeechSynthesisUtterance,
  );
  const silentAdapted =
    item?.kind === "listening" &&
    (settings.silent || !voiceReady || Boolean(revealed[index]));

  useEffect(() => {
    setSpeechError("");
    cancelSpeech.current?.();
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
    return () => cancelSpeech.current?.();
  }, [index, attempt]);

  useEffect(() => {
    if (answer) nextButton.current?.focus({ preventScroll: true });
  }, [answer]);

  if (!item) {
    const total = initialTotal || items.length;
    const roundScore = Object.values(answers).filter((a) => a.correct).length;
    const effectiveScore = baseCorrect + roundScore;
    const accuracy = calcAccuracy(effectiveScore, total);
    const passed = isPassed(effectiveScore, total, EXAM_PASS_PCT);
    const missedItems = items.filter((_, i) => !answers[i]?.correct);

    const breakdown: { label: string; correct: number; total: number }[] = [
      {
        label: "Kelime",
        rows: round.items.filter((it) => it.kind === "vocab"),
      },
      {
        label: "Dil Bilgisi",
        rows: round.items.filter((it) => it.kind === "grammar"),
      },
      {
        label: "Okuma & Dinleme",
        rows: round.items.filter(
          (it) => it.kind === "reading" || it.kind === "listening",
        ),
      },
    ]
      .filter((g) => g.rows.length > 0)
      .map((g) => ({
        label: g.label,
        total: g.rows.length,
        correct: g.rows.filter((it) => allResults[it.id]).length,
      }));

    if (!passed) {
      const retryPool = missedItems.length ? missedItems : round.items;
      return (
        <section className="session items-center justify-center text-center retry-threshold-screen">
          <RotateCcw size={64} color="var(--retry)" />
          <h1 ref={heading} tabIndex={-1}>
            Neredeyse oldu! Bir tur daha pekiştirelim
          </h1>
          <p>
            {effectiveScore} / {total} doğru · %{accuracy} doğruluk. Ünite
            sınavını geçip kilidi açmak için en az %{EXAM_PASS_PCT} gerekiyor.
          </p>
          <div className="unit-test-breakdown panel" aria-label="Kategori özeti">
            {breakdown.map((b) => (
              <div key={b.label} className="row">
                <strong>{b.label}</strong>
                <span>
                  {b.correct} / {b.total}
                </span>
              </div>
            ))}
          </div>
          <button
            className="primary"
            onClick={() => {
              setItems(retryPool);
              setBaseCorrect(effectiveScore);
              setAnswers({});
              setHeard({});
              setRevealed({});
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
          Ünite Sınavı tamamlandı!
        </h1>
        <p>
          {effectiveScore} / {total} doğru · %{accuracy} doğruluk
        </p>
        <div className="unit-test-breakdown panel" aria-label="Kategori özeti">
          {breakdown.map((b) => (
            <div key={b.label} className="row">
              <strong>{b.label}</strong>
              <span>
                {b.correct} / {b.total}
              </span>
            </div>
          ))}
        </div>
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
            Yola Dön <ArrowRight size={20} />
          </button>
        )}
      </section>
    );
  }

  function playListening(text: string, rate?: SpeechRate) {
    setSpeechError("");
    cancelSpeech.current = speakOffline(
      text,
      state.lang,
      settings,
      () => setHeard((prev) => ({ ...prev, [index]: true })),
      setSpeechError,
      rate,
    );
  }

  function choose(choiceIdx: number) {
    if (answer || saving) return;
    stopSpeech();
    const correct = choiceIdx === item.answer;
    triggerHaptic(correct ? "correct" : "incorrect", state.haptics);
    playSfx(correct ? "correct" : "incorrect", {
      enabled: state.sfx,
      silent: state.audio.silent,
    });
    setAnswers((prev) => ({
      ...prev,
      [index]: { choice: choiceIdx, correct },
    }));
    setAllResults((prev) => ({
      ...prev,
      [item.id]: correct,
    }));
  }

  async function next() {
    if (!answer || saving) return;
    cancelSpeech.current?.();
    if (index + 1 < items.length) {
      setIndex(index + 1);
      return;
    }
    const roundScore = Object.values(answers).filter((a) => a.correct).length;
    const effectiveScore = baseCorrect + roundScore;
    const total = initialTotal || items.length;
    const passed = isPassed(effectiveScore, total, EXAM_PASS_PCT);
    const now = Date.now();

    setSaving(true);
    const saved = await change(
      (current) => {
        const progress = { ...current.progress };
        const mistakes = { ...current.grammar.mistakes };

        items.forEach((it, idx) => {
          const rec = answers[idx];
          if (!rec) return;
          if (it.kind === "vocab" || it.kind === "listening") {
            const rawCardId =
              it.cardId ??
              (it.id.startsWith("ut-vocab-")
                ? it.id.slice("ut-vocab-".length)
                : it.id.startsWith("ut-listen-card-")
                  ? it.id.slice("ut-listen-card-".length)
                  : undefined);
            if (rawCardId && catalogCardSet.has(rawCardId)) {
              progress[rawCardId] = rec.correct
                ? review(progress[rawCardId], 4, now)
                : { ...review(progress[rawCardId], 1, now), due: now };
            }
          } else if (it.kind === "grammar") {
            const exId =
              it.exerciseId ??
              (it.id.startsWith("ut-grammar-")
                ? it.id.slice("ut-grammar-".length)
                : undefined);
            if (exId && catalogExerciseSet.has(exId)) {
              const prev = mistakes[exId];
              if (!rec.correct) {
                mistakes[exId] = { misses: (prev?.misses ?? 0) + 1, streak: 0 };
              } else if (prev && prev.streak < masteryTarget) {
                mistakes[exId] = { ...prev, streak: prev.streak + 1 };
              }
            }
          }
        });

        return {
          ...current,
          progress,
          grammar: {
            ...current.grammar,
            mistakes,
          },
          activity: recordActivity(current.activity, state.lang),
        };
      },
      passed,
      attempt * 1000 + 999,
    );
    setSaving(false);
    if (saved) setIndex(index + 1);
  }

  const feedback = answer
    ? answer.correct
      ? "correct"
      : "incorrect"
    : undefined;
  const listeningLocked =
    item.kind === "listening" && !silentAdapted && !heard[index];
  const badgeText =
    item.kind === "listening" && silentAdapted
      ? "Bağlam · Sessiz Mod"
      : kindLabels[item.kind];

  return (
    <section className="session study unit-test-session">
      <div className="row grammar-session-bar">
        <button className="square" aria-label="Yola dön" onClick={close}>
          <X />
        </button>
        <strong>{round.title}</strong>
        <span>
          {index + 1} / {items.length}
        </span>
      </div>
      <SilentToggle {...{ state, change }} />
      <progress
        aria-label="Ünite testi ilerlemesi"
        max={items.length}
        value={index + Number(!!answer)}
      />
      {jp && <Options state={state} change={change} />}

      <div className="study-content" key={`${index}-${String(!!answer)}`}>
        <div className="panel grammar-question" data-feedback={feedback}>
          <span className="unit-test-badge" data-kind={item.kind}>
            {badgeText}
          </span>
          {item.kind === "vocab" && (
            <>
              <h1 ref={heading} tabIndex={-1}>
                Doğru anlamı seç
              </h1>
              <div className="unit-test-prompt">
                {jp && state.furigana && item.furigana && item.furigana !== item.front && (
                  <small lang="ja">{item.furigana}</small>
                )}
                <strong lang={jp ? "ja" : "en"}>{item.front}</strong>
                {jp && state.romaji && item.romaji && (
                  <small lang="ja-Latn">{item.romaji}</small>
                )}
              </div>
              <ListenButton
                text={item.front}
                lang={state.lang}
                label="Dinle"
                description="Kelimeyi dinle"
              />
            </>
          )}
          {item.kind === "grammar" && (
            <>
              <small>{item.lessonTitle}</small>
              <h1 ref={heading} tabIndex={-1}>
                Boşluk Doldurma
              </h1>
              <p>{item.prompt}</p>
              <GrammarReading value={item.sentence} state={state} />
              {!answer && (
                <div className="grammar-listen-row">
                  <ListenButton
                    text={item.sentence.text.replace(
                      /___+/g,
                      jp ? "、" : " ... ",
                    )}
                    lang={state.lang}
                    label="Cümleyi Dinle"
                    description="Soru cümlesini dinle"
                  />
                </div>
              )}
            </>
          )}
          {item.kind === "reading" && (
            <>
              <small>{item.storyTitle}</small>
              <h1 ref={heading} tabIndex={-1}>
                Okuduğunu Anlama
              </h1>
              <div className="unit-test-evidence">
                <GrammarReading value={item.evidence} state={state} />
              </div>
              <p>{item.promptTr}</p>
            </>
          )}
          {item.kind === "listening" && (
            <>
              <h1 ref={heading} tabIndex={-1}>
                {silentAdapted
                  ? "Cümlenin anlamını seç"
                  : "Dinle ve anlamını seç"}
              </h1>
              {silentAdapted ? (
                <div className="unit-test-prompt">
                  <GrammarReading
                    value={{
                      text: item.promptText,
                      furigana: item.furigana,
                      romaji: item.romaji,
                    }}
                    state={state}
                  />
                  {settings.silent && (
                    <small>
                      Sessiz Metro Modu açık olduğu için soru okuma-eşleştirme
                      olarak uyarlandı.
                    </small>
                  )}
                </div>
              ) : (
                <div className="practice-actions">
                  <button
                    type="button"
                    className="audio-button practice-emphasis"
                    onClick={() => playListening(item.promptText)}
                  >
                    <Volume2 size={18} />{" "}
                    {heard[index] ? "Tekrar Dinle" : "Dinle"}
                  </button>
                  <button
                    type="button"
                    className="audio-button"
                    onClick={() => playListening(item.promptText, 0.75)}
                  >
                    Yavaş (0.75x)
                  </button>
                  {speechError && !answer && (
                    <button
                      type="button"
                      className="audio-button"
                      onClick={() =>
                        setRevealed((prev) => ({ ...prev, [index]: true }))
                      }
                    >
                      Metni Göster
                    </button>
                  )}
                </div>
              )}
              {speechError && (
                <small role="status" className="practice-notice">
                  {speechError}
                </small>
              )}
            </>
          )}
        </div>

        <div className="grammar-controls">
          <div className="grammar-choices">
            {item.options.map((opt, optIdx) => {
              const mark = answer
                ? optIdx === item.answer
                  ? "correct"
                  : optIdx === answer.choice
                    ? "incorrect"
                    : undefined
                : undefined;
              return (
                <button
                  key={optIdx}
                  disabled={Boolean(answer) || listeningLocked}
                  data-mark={mark}
                  onClick={() => choose(optIdx)}
                >
                  {typeof opt === "string" ? (
                    <span>{opt}</span>
                  ) : (
                    <GrammarReading value={opt} state={state} />
                  )}
                  {mark && (
                    <span className="feedback-badge" aria-hidden="true">
                      {mark === "correct" ? "✓" : "✕"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div aria-live="polite" aria-atomic="true">
            {answer && (
              <div
                className="panel grammar-feedback"
                data-mark={answer.correct ? "correct" : "incorrect"}
              >
                <span className="feedback-banner-head">
                  <span className="feedback-icon" aria-hidden="true">
                    {answer.correct ? "✓" : "✕"}
                  </span>
                  <strong>
                    {answer.correct ? "Doğru!" : "Bu kez olmadı."}
                  </strong>
                </span>
                {item.kind === "vocab" && (
                  <>
                    <p>
                      <strong lang={jp ? "ja" : "en"}>{item.front}</strong> ·{" "}
                      {item.meaning}
                    </p>
                    <small lang={jp ? "ja" : "en"}>{item.example}</small>
                    <small>{item.translation}</small>
                  </>
                )}
                {item.kind === "grammar" && (
                  <>
                    <p>
                      {item.sentence.text.replace(
                        /___+/g,
                        item.options[item.answer].text,
                      )}
                    </p>
                    <p>{item.feedback}</p>
                  </>
                )}
                {item.kind === "reading" && <p>{item.feedbackTr}</p>}
                {item.kind === "listening" && (
                  <>
                    <p>
                      <GrammarReading
                        value={{
                          text: item.promptText,
                          furigana: item.furigana,
                          romaji: item.romaji,
                        }}
                        state={state}
                      />
                    </p>
                    <small>{item.translation}</small>
                  </>
                )}
                <div className="grammar-listen-row">
                  <ListenButton
                    text={itemAudioText(item, state)}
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
        {answer && (
          <button
            ref={nextButton}
            className="primary"
            disabled={saving}
            onClick={() => void next()}
          >
            {index + 1 === items.length ? "Sonucu Gör" : "Devam Et"}{" "}
            <ArrowRight size={20} />
          </button>
        )}
      </div>
    </section>
  );
}
