import { Canvas3D } from "../../components/Canvas3D";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, RotateCw, Timer, X, Zap } from "lucide-react";
import {
  loadEnglishContrastDrills,
  type ContrastDrillItem,
} from "../../data";
import type { Change, State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { playSfx } from "../../engine/sfx";
import {
  buildJapaneseReflexQuestions,
  type ReflexCategory,
  type ReflexQuestion,
} from "../../engine/jpConjugate";
import { effectiveScopeLabel } from "../../engine/scope";
import type { Run } from "../../engine/session";
import { Options } from "../flashcards/Session";
import { ListenButton } from "./Audio";

const DRILL_SECONDS = 120;
const ROUND_SIZE = 10;
const GUIDED_SIZE = 6;

const EN_LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;

const EN_CATEGORY_LABELS: Record<string, string> = {
  all: "Karma",
  articles: "a / an / the / Ø",
  tense: "Past vs Perfect",
  "make-do": "make / do",
  "since-for": "since / for",
  prepositions: "in / on / at",
};

const JP_CATEGORY_LABELS: Record<string, string> = {
  all: "Karma",
  conjugation: "Fiil Çekimi",
  particles: "Edatlar (は/が/を/に/で)",
};

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildEnglishReflexQuestions(
  items: ContrastDrillItem[],
  activeLevel: string,
  focus: ReflexCategory,
  allLevels: boolean,
  limit = ROUND_SIZE,
): ReflexQuestion[] {
  const maxIdx = Math.max(
    0,
    EN_LEVELS.indexOf(activeLevel as (typeof EN_LEVELS)[number]),
  );
  const allowedLevels = allLevels
    ? new Set<string>(EN_LEVELS)
    : new Set<string>(EN_LEVELS.slice(0, maxIdx + 1));

  let filtered = items.filter((it) => allowedLevels.has(it.level));
  if (focus !== "all") {
    filtered = filtered.filter((it) => it.category === focus);
  }
  // If filtering by category on A1 leaves fewer than limit, widen to all levels so user always gets a rich drill
  if (filtered.length < Math.min(4, limit) && focus !== "all") {
    filtered = items.filter((it) => it.category === focus);
  }

  return shuffle(filtered)
    .slice(0, limit)
    .map((it) => {
      const correctText = it.options[it.answer];
      const spokenReplacement = correctText.startsWith("Ø")
        ? ""
        : correctText.replace(/\s*\/\s*/g, " ");
      const audioText = it.sentence
        .replace(/___+/g, spokenReplacement)
        .replace(/\s{2,}/g, " ")
        .trim();
      return {
        id: it.id,
        category: it.category,
        badge: EN_CATEGORY_LABELS[it.category] ?? it.category,
        promptTr: it.promptTr,
        sentence: { text: it.sentence },
        options: it.options.map((text) => ({ text })),
        answer: it.answer,
        tipTr: it.tipTr,
        audioText,
      };
    });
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
  const effectiveLevel = run?.reflexLevel ?? activeLevel;
  const scopeLabel = effectiveScopeLabel(state.lang, effectiveLevel, false);

  const [enPack, setEnPack] = useState<ContrastDrillItem[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [scopedOnly, setScopedOnly] = useState(true);
  const [category, setCategory] = useState<ReflexCategory>(
    run?.reflexCategory ?? "all",
  );
  const [questions, setQuestions] = useState<ReflexQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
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
    setQuestions([]);
    setCategory(run?.reflexCategory ?? "all");
    setIndex(0);
    setChoice(null);
    setScore(0);
    setAnsweredCount(0);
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
      setIndex(0);
      setChoice(null);
      setScore(0);
      setAnsweredCount(0);
      setRemaining(DRILL_SECONDS);
      setFinished(false);
      setTimedOut(false);
    }
  }, [guided, jp, enPack, effectiveLevel, run?.reflexCategory, questions.length, finished]);

  const active = questions.length > 0 && !finished;
  const current = questions[index];

  // 2-minute live countdown timer in free mode (pauses while inspecting post-answer feedback).
  useEffect(() => {
    if (guided || !active || !current || choice !== null) return;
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
  }, [guided, active, current, choice, remaining]);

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
    setIndex(0);
    setChoice(null);
    setScore(0);
    setAnsweredCount(0);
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
    setChoice(optIdx);
    setAnsweredCount((n) => n + 1);
    if (correct) setScore((n) => n + 1);
  }

  async function next() {
    if (choice === null || saving) return;
    if (index + 1 < questions.length) {
      setIndex(index + 1);
      setChoice(null);
      return;
    }
    setSaving(true);
    await change(
      (s) => ({
        ...s,
        activity: recordActivity(s.activity, state.lang),
      }),
      guided,
      0,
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
    const total = timedOut ? Math.max(answeredCount, 1) : questions.length;
    const accuracy = Math.round((score / total) * 100);
    const elapsed = DRILL_SECONDS - remaining;
    return (
      <section
        className="panel practice-panel reflex-done items-center text-center"
        data-mark={accuracy >= 70 ? "correct" : undefined}
      >
        <Canvas3D burst />
        {guided && <CheckCircle2 size={58} color="var(--ok)" />}
        <h2>{timedOut ? "Süre doldu!" : "Refleks turu tamamlandı!"}</h2>
        <p>
          <strong>
            {score} / {answeredCount} doğru
          </strong>{" "}
          · %{accuracy} doğruluk{!guided ? ` · ${elapsed} sn` : ""}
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
