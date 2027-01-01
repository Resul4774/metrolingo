import { Canvas3D } from "../../components/Canvas3D";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  RotateCw,
  Timer,
  X,
  Zap,
} from "lucide-react";
import {
  loadEnglishContrastDrills,
  type ContrastDrillItem,
} from "../../data";
import { catalogCardSet } from "../../data/catalog";
import { japaneseExpansionPacks } from "../../data/decks";
import type { Change, State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import {
  clearReflexMistake,
  recordReflexMistake,
} from "../../engine/reflexQueue";
import { playSfx } from "../../engine/sfx";
import {
  buildJapaneseReflexQuestions,
  type ReflexCategory,
  type ReflexQuestion,
} from "../../engine/jpConjugate";
import {
  buildEnglishReflexQuestions,
  EN_CATEGORY_LABELS,
} from "../../engine/enReflex";
import { effectiveScopeLabel } from "../../engine/scope";
import type { Run } from "../../engine/session";
import { review } from "../../engine/srs";
import {
  calcAccuracy,
  isPassed,
  LESSON_PASS_PCT,
} from "../../engine/thresholds";
import { Options } from "../flashcards/Session";
import { ListenButton } from "./Audio";

const DRILL_SECONDS = 120;
const ROUND_SIZE = 10;
const GUIDED_SIZE = 6;

const JP_CATEGORY_LABELS: Record<string, string> = {
  all: "Karma",
  conjugation: "Fiil Çekimi",
  particles: "Edatlar (は/が/を/に/で)",
};

export { buildEnglishReflexQuestions };

const japaneseVerbDecks = [
  "n5", "n5_expansion", "n4", "n3", "n2", "n1",
  ...Object.values(japaneseExpansionPacks),
];

function findVerbCardId(verbDict?: string): string | undefined {
  if (!verbDict) return undefined;
  for (const deck of japaneseVerbDecks) {
    const id = `${deck}/${verbDict}`;
    if (catalogCardSet.has(id)) return id;
  }
  return undefined;
}

function formatClock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function Reflex({
  state,
  change,
  activeLevel,
  run,
  navigate,
  onAdvance,
  nextTitle,
}: {
  state: State;
  change: Change;
  activeLevel: string;
  run?: Run;
  navigate?: (path: string) => void;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const jp = state.lang === "jp";
  const guided = Boolean(run?.step);
  const isMistakeReview = Boolean(run?.reflexQuestions?.length) && !guided;
  const effectiveLevel = run?.reflexLevel ?? activeLevel;
  const scopeLabel = effectiveScopeLabel(state.lang, effectiveLevel, false);

  const [enPack, setEnPack] = useState<ContrastDrillItem[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [scopedOnly, setScopedOnly] = useState(true);
  const [category, setCategory] = useState<ReflexCategory>(
    run?.reflexCategory ?? "all",
  );
  const [questions, setQuestions] = useState<ReflexQuestion[]>(
    () => run?.reflexQuestions ?? [],
  );
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [baseCorrect, setBaseCorrect] = useState(0);
  const [initialTotal, setInitialTotal] = useState(
    () => run?.reflexQuestions?.length ?? 0,
  );
  const [missedQuestions, setMissedQuestions] = useState<ReflexQuestion[]>([]);
  const [missedVerbCardIds, setMissedVerbCardIds] = useState<string[]>([]);
  const [remaining, setRemaining] = useState(DRILL_SECONDS);
  const [finished, setFinished] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (jp) return;
    let alive = true;
    loadEnglishContrastDrills()
      .then((rows) => {
        if (!alive) return;
        if (!rows.length) setLoadError(true);
        else setEnPack(rows);
      })
      .catch(() => {
        if (alive) setLoadError(true);
      });
    return () => {
      alive = false;
    };
  }, [jp]);

  // Reset drill state if language switches.
  useEffect(() => {
    const initial = run?.reflexQuestions ?? [];
    setQuestions(initial);
    setCategory(run?.reflexCategory ?? "all");
    setIndex(0);
    setChoice(null);
    setScore(0);
    setAnsweredCount(0);
    setAttempt(0);
    setBaseCorrect(0);
    setInitialTotal(initial.length);
    setMissedQuestions([]);
    setMissedVerbCardIds([]);
    setRemaining(DRILL_SECONDS);
    setFinished(false);
    setTimedOut(false);
  }, [state.lang, run?.id]);

  // Auto-start guided linear-path reflex step immediately once data is ready.
  useEffect(() => {
    if (!guided || questions.length > 0 || finished) return;
    if (!jp && !enPack) return;
    const focus = run?.reflexCategory ?? "all";
    const nextQuestions = jp
      ? buildJapaneseReflexQuestions(
          effectiveLevel,
          focus === "conjugation" || focus === "particles" ? focus : "all",
          GUIDED_SIZE,
          false,
        )
      : buildEnglishReflexQuestions(
          enPack ?? [],
          effectiveLevel,
          focus,
          false,
          GUIDED_SIZE,
        );
    if (nextQuestions.length > 0) {
      setQuestions(nextQuestions);
      setInitialTotal(nextQuestions.length);
      setIndex(0);
      setChoice(null);
      setScore(0);
      setAnsweredCount(0);
      setAttempt(0);
      setBaseCorrect(0);
      setMissedQuestions([]);
      setMissedVerbCardIds([]);
      setRemaining(DRILL_SECONDS);
      setFinished(false);
      setTimedOut(false);
    }
  }, [guided, jp, enPack, effectiveLevel, run?.reflexCategory, questions.length, finished]);

  const active = questions.length > 0 && !finished;
  const current = questions[index];

  // 2-minute live countdown timer in free mode (pauses while inspecting post-answer feedback).
  useEffect(() => {
    if (guided || isMistakeReview || !active || !current || choice !== null)
      return;
    if (remaining <= 0) {
      setTimedOut(true);
      setFinished(true);
      void change((s) => ({
        ...s,
        activity: recordActivity(s.activity, state.lang),
      }));
      return;
    }
    const timer = window.setTimeout(() => setRemaining((r) => r - 1), 1000);
    return () => clearTimeout(timer);
  }, [guided, isMistakeReview, active, current, choice, remaining]);

  function startRound() {
    const size = guided ? GUIDED_SIZE : ROUND_SIZE;
    const nextQuestions = jp
      ? buildJapaneseReflexQuestions(
          effectiveLevel,
          category === "conjugation" || category === "particles"
            ? category
            : "all",
          size,
          !scopedOnly,
        )
      : buildEnglishReflexQuestions(
          enPack ?? [],
          effectiveLevel,
          category,
          !scopedOnly,
          size,
        );
    setQuestions(nextQuestions);
    setInitialTotal(nextQuestions.length);
    setIndex(0);
    setChoice(null);
    setScore(0);
    setAnsweredCount(0);
    setAttempt(0);
    setBaseCorrect(0);
    setMissedQuestions([]);
    setMissedVerbCardIds([]);
    setRemaining(DRILL_SECONDS);
    setFinished(false);
    setTimedOut(false);
  }

  function handleAnswer(optIdx: number) {
    if (!current || choice !== null || saving) return;
    const correct = optIdx === current.answer;
    triggerHaptic(correct ? "correct" : "incorrect", state.haptics);
    playSfx(correct ? "correct" : "incorrect", {
      enabled: state.sfx,
      silent: state.audio.silent,
    });
    if (correct) {
      clearReflexMistake(state.lang, current.id);
      setScore((n) => n + 1);
    } else {
      recordReflexMistake(state.lang, current);
      setMissedQuestions((prev) =>
        prev.some((m) => m.id === current.id) ? prev : [...prev, current],
      );
      const verbCardId = findVerbCardId(current.verbDict);
      if (verbCardId) {
        setMissedVerbCardIds((prev) =>
          prev.includes(verbCardId) ? prev : [...prev, verbCardId],
        );
      }
    }
    setChoice(optIdx);
    setAnsweredCount((n) => n + 1);
  }

  async function next() {
    if (choice === null || saving) return;
    if (index + 1 < questions.length) {
      setIndex(index + 1);
      setChoice(null);
      return;
    }
    const effectiveCorrect = baseCorrect + score;
    const totalTarget = initialTotal || questions.length;
    const passed =
      !guided || isPassed(effectiveCorrect, totalTarget, LESSON_PASS_PCT);
    setSaving(true);
    const now = Date.now();
    await change(
      (s) => {
        const nextProgress = { ...s.progress };
        for (const cardId of missedVerbCardIds) {
          nextProgress[cardId] = {
            ...review(nextProgress[cardId], 1, now),
            due: now,
          };
        }
        return {
          ...s,
          progress: nextProgress,
          activity: recordActivity(s.activity, state.lang),
        };
      },
      guided && passed,
      attempt * 1000 + 999,
    );
    setSaving(false);
    setFinished(true);
  }

  const categoryEntries = Object.entries(
    jp ? JP_CATEGORY_LABELS : EN_CATEGORY_LABELS,
  );

  // Loading state for guided EN reflex while contrast_drills.json resolves
  if (guided && !questions.length && !finished) {
    return (
      <section className="panel practice-panel reflex-hub">
        <div className="row">
          <h2>{jp ? "Çekim & Edat Refleksi" : "Türkçe Tuzak Kontrastı"}</h2>
          {navigate && (
            <button
              type="button"
              className="square"
              aria-label="Yola dön"
              onClick={() => navigate("/")}
            >
              <X />
            </button>
          )}
        </div>
        {loadError ? (
          <p role="status" className="practice-notice">
            Kontrast paketi yüklenemedi.
          </p>
        ) : (
          <p role="status">Refleks soruları hazırlanıyor…</p>
        )}
      </section>
    );
  }

  // Free-mode setup screen
  if (!questions.length) {
    return (
      <section className="panel practice-panel reflex-hub">
        <div className="row">
          <h2>{jp ? "Çekim & Edat Refleksi" : "Kontrast Refleks Drili"}</h2>
          <span className="reflex-timer">
            <Timer size={15} aria-hidden /> 02:00
          </span>
        </div>
        <p>
          {jp
            ? "2 dakikada fiil çekimlerini (ます / て / ない / た) ve çekirdek edatları (は / が / を / に / で) otomatiğe bağla."
            : "Türkçe konuşanların en çok karıştırdığı ikililerde (a/an/the/Ø, Past vs Perfect, make/do, since/for, in/on/at) hızlı karar refleksi kazan."}
        </p>

        <div
          className="scope-toggle-row"
          role="group"
          aria-label="Refleks seviye kapsamı"
        >
          <button
            type="button"
            className="audio-button"
            aria-pressed={scopedOnly}
            onClick={() => setScopedOnly(true)}
          >
            Aktif seviye ({scopeLabel})
          </button>
          <button
            type="button"
            className="audio-button"
            aria-pressed={!scopedOnly}
            onClick={() => setScopedOnly(false)}
          >
            Tüm seviyeler
          </button>
        </div>

        <div
          className="reflex-categories"
          role="group"
          aria-label="Refleks odak konusu"
        >
          {categoryEntries.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="audio-button"
              aria-pressed={category === key}
              onClick={() => setCategory(key as ReflexCategory)}
            >
              {label}
            </button>
          ))}
        </div>

        {!jp && loadError && (
          <p role="status" className="practice-notice">
            İngilizce kontrast paketi yüklenemedi. Bağlantını kontrol edip
            tekrar dene.
          </p>
        )}

        <button
          className="primary"
          disabled={!jp && !enPack}
          onClick={startRound}
        >
          <Zap size={18} aria-hidden />{" "}
          {!jp && !enPack
            ? "Dril hazırlanıyor…"
            : "Refleks Turuna Başla (2 dk)"}
        </button>
      </section>
    );
  }

  // Finished screen
  if (finished || !current) {
    const effectiveCorrect = baseCorrect + score;
    const total = timedOut
      ? Math.max(answeredCount, 1)
      : guided
        ? initialTotal || questions.length
        : questions.length;
    const accuracy = calcAccuracy(
      guided ? effectiveCorrect : score,
      total,
    );
    const passed =
      !guided || isPassed(effectiveCorrect, total, LESSON_PASS_PCT);
    const elapsed = DRILL_SECONDS - remaining;

    if (guided && !passed) {
      const retryPool = missedQuestions.length ? missedQuestions : questions;
      return (
        <section className="panel practice-panel reflex-done retry-threshold-screen items-center text-center">
          <RotateCcw size={58} color="var(--retry)" />
          <h2>Neredeyse oldu! Bir tur daha pekiştirelim</h2>
          <p>
            <strong>
              {effectiveCorrect} / {total} doğru
            </strong>{" "}
            · %{accuracy} doğruluk. Kilidi açmak için en az %{LESSON_PASS_PCT}{" "}
            gerekiyor.
          </p>
          <div className="step-chain-actions">
            <button
              className="primary"
              onClick={() => {
                setQuestions(retryPool);
                setBaseCorrect(effectiveCorrect);
                setMissedQuestions([]);
                setIndex(0);
                setChoice(null);
                setScore(0);
                setAnsweredCount(0);
                setAttempt((a) => a + 1);
                setFinished(false);
              }}
            >
              Takıldıklarını Tekrar Dene <RotateCcw size={18} />
            </button>
            {navigate && (
              <button className="audio-button" onClick={() => navigate("/")}>
                Yola Dön
              </button>
            )}
          </div>
        </section>
      );
    }

    return (
      <section
        className="panel practice-panel reflex-done items-center text-center"
        data-mark={accuracy >= LESSON_PASS_PCT ? "correct" : undefined}
      >
        <Canvas3D burst />
        {guided && <CheckCircle2 size={58} color="var(--ok)" />}
        <h2>{timedOut ? "Süre doldu!" : "Refleks turu tamamlandı!"}</h2>
        <p>
          <strong>
            {guided ? effectiveCorrect : score} / {guided ? total : answeredCount} doğru
          </strong>{" "}
          · %{accuracy} doğruluk{!guided && !isMistakeReview ? ` · ${elapsed} sn` : ""}
        </p>
        {guided ? (
          <div className="step-chain-actions">
            {nextTitle && (
              <p className="next-step-hint">Sırada: {nextTitle}</p>
            )}
            {onAdvance ? (
              <>
                <button className="primary" onClick={onAdvance}>
                  Sıradaki Adıma Geç <ArrowRight size={18} />
                </button>
                {navigate && (
                  <button
                    className="audio-button"
                    onClick={() => navigate("/")}
                  >
                    Yola Dön
                  </button>
                )}
              </>
            ) : (
              navigate && (
                <button className="primary" onClick={() => navigate("/")}>
                  Yola Dön <ArrowRight size={18} />
                </button>
              )
            )}
          </div>
        ) : (
          <div className="practice-actions">
            {isMistakeReview && navigate ? (
              <button
                className="primary"
                onClick={() => navigate("/decks")}
              >
                Tekrar Merkezine Dön
              </button>
            ) : (
              <>
                <button className="primary" onClick={startRound}>
                  <RotateCw size={18} /> Yeni Tur
                </button>
                <button
                  className="audio-button"
                  onClick={() => {
                    setQuestions([]);
                    setFinished(false);
                  }}
                >
                  Konu Değiştir
                </button>
              </>
            )}
          </div>
        )}
      </section>
    );
  }

  const feedback =
    choice !== null
      ? choice === current.answer
        ? "correct"
        : "incorrect"
      : undefined;

  return (
    <section
      className="panel practice-panel reflex-active"
      data-feedback={feedback}
    >
      <div className="row reflex-meta">
        {guided && navigate && (
          <button
            type="button"
            className="square"
            aria-label="Yola dön"
            onClick={() => navigate("/")}
          >
            <X />
          </button>
        )}
        <span className="unit-test-badge">{current.badge}</span>
        {!guided && (
          <span className="reflex-timer" aria-label="Kalan süre">
            <Timer size={15} aria-hidden /> {formatClock(remaining)}
          </span>
        )}
        <b>
          {index + 1} / {questions.length}
        </b>
      </div>
      <progress
        aria-label="Refleks ilerlemesi"
        value={index + Number(choice !== null)}
        max={questions.length}
      />
      {jp && <Options state={state} change={change} />}

      <div className="reflex-question">
        <p className="reflex-prompt">{current.promptTr}</p>
        <div className="grammar-reading reflex-sentence">
          {jp &&
            state.furigana &&
            current.sentence.furigana &&
            current.sentence.furigana !== current.sentence.text && (
              <small lang="ja">{current.sentence.furigana}</small>
            )}
          <strong lang={jp ? "ja" : "en"}>{current.sentence.text}</strong>
          {jp && state.romaji && current.sentence.romaji && (
            <small lang="ja-Latn">{current.sentence.romaji}</small>
          )}
        </div>
      </div>

      <div className="grammar-choices reflex-choices">
        {current.options.map((opt, optIdx) => {
          const mark =
            choice !== null
              ? optIdx === current.answer
                ? "correct"
                : optIdx === choice
                  ? "incorrect"
                  : undefined
              : undefined;
          return (
            <button
              key={opt.text + optIdx}
              disabled={choice !== null}
              data-mark={mark}
              onClick={() => handleAnswer(optIdx)}
            >
              <span className="grammar-reading">
                {jp &&
                  state.furigana &&
                  opt.furigana &&
                  opt.furigana !== opt.text && (
                    <small lang="ja">{opt.furigana}</small>
                  )}
                <span lang={jp ? "ja" : "en"}>{opt.text}</span>
                {jp && state.romaji && opt.romaji && (
                  <small lang="ja-Latn">{opt.romaji}</small>
                )}
              </span>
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
        <>
          <div role="status" className="feedback-banner" data-mark={feedback}>
            <span className="feedback-banner-head">
              <span className="feedback-icon" aria-hidden="true">
                {choice === current.answer ? "✓" : "✕"}
              </span>
              <strong>
                {choice === current.answer
                  ? "Harika refleks!"
                  : `Doğrusu: ${current.options[current.answer].text}`}
              </strong>
            </span>
            <p>{current.tipTr}</p>
            <div className="grammar-listen-row">
              <ListenButton
                text={current.audioText}
                lang={state.lang}
                label="Dinle"
                description="Doğru yanıtı dinle"
              />
            </div>
          </div>
          <button
            className="primary"
            disabled={saving}
            onClick={() => void next()}
          >
            {index + 1 === questions.length ? "Sonucu Gör" : "Sonraki Soru"}{" "}
            <ArrowRight size={18} />
          </button>
        </>
      )}
    </section>
  );
}
