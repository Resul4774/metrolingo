import { Canvas3D } from "../../components/Canvas3D";
import { useDraft, type Destination, type Run } from "../../engine/session";
import type { Change } from "../../db/storage";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, AudioLines, RotateCcw, RotateCw, Volume2 } from "lucide-react";
import type { Deck } from "../../data";
import type { State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { playSfx } from "../../engine/sfx";
import {
  effectiveScopeLabel,
  scopeDecksForLevel,
  scopeStoriesForLevel,
} from "../../engine/scope";
import {
  calcAccuracy,
  isPassed,
  LESSON_PASS_PCT,
} from "../../engine/thresholds";
import {
  offlineVoice,
  speakOffline,
  stopSpeech,
  type SpeechRate,
} from "../../engine/tts";
import {
  sentenceReading,
  sentenceRomaji,
  sentenceText,
  type Story,
} from "../reading/model";
import { Options } from "../flashcards/Session";
import { useAudio } from "./Audio";

type Prompt = {
  text: string;
  translation: string;
  furigana?: string;
  romaji?: string;
};
type Question = { prompt: Prompt; options: string[] };
const drillSize = 5;

function shuffle<T>(items: T[]) {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function uniquePrompts(items: Prompt[]) {
  const spoken = new Set<string>();
  const translated = new Set<string>();
  return items.filter((item) => {
    const normalize = (text: string) =>
      text.toLocaleLowerCase("tr").replace(/\p{P}/gu, "").trim();
    const text = normalize(item.text),
      translation = normalize(item.translation);
    if (spoken.has(text) || translated.has(translation)) return false;
    spoken.add(text);
    translated.add(translation);
    return true;
  });
}

function makeDrill(decks: Deck[], stories: Story[], jp: boolean): Question[] {
  const words = shuffle(
    uniquePrompts(
      decks.flatMap(({ cards }) =>
        cards.flatMap(({ front, meaning, furigana, romaji }) =>
          meaning
            ? [{ text: front, translation: meaning, furigana, romaji }]
            : [],
        ),
      ),
    ),
  );
  const sentences = shuffle(
    uniquePrompts(
      stories.flatMap(({ sentences }) =>
        sentences.map((sentence) => ({
          text: sentenceText(sentence, jp ? "jp" : "en"),
          translation: sentence.translationTr,
          furigana: jp ? sentenceReading(sentence) : undefined,
          romaji: jp ? sentenceRomaji(sentence) : undefined,
        })),
      ),
    ),
  );
  return Array.from({ length: drillSize }, (_, index) => {
    const pool =
      words.length < 4
        ? sentences
        : sentences.length < 4
          ? words
          : index % 2 === 0
            ? words
            : sentences;
    const prompt =
      pool[
        words.length < 4 || sentences.length < 4 ? index : Math.floor(index / 2)
      ];
    const distractors = shuffle(pool.filter((item) => item !== prompt)).slice(
      0,
      3,
    );
    return {
      prompt,
      options: shuffle(
        [prompt, ...distractors].map(({ translation }) => translation),
      ),
    };
  });
}

export function Listening({
  decks,
  open,
  run,
  stories,
  state,
  change,
  navigate,
  activeLevel,
  onAdvance,
  nextTitle,
}: {
  decks: Deck[];
  open: (d: Destination) => void;
  run?: Run;
  stories: Story[];
  state: State;
  change: Change;
  navigate: (path: string) => void;
  activeLevel: string;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const { settings, voices } = useAudio();
  const [scopedOnly, setScopedOnly] = useDraft("scopedOnly", true);
  const [questions, setQuestions] = useDraft<Question[]>("questions", []);
  const [index, setIndex] = useDraft("index", 0);
  const [heard, setHeard] = useDraft("heard", false);
  const [choice, setChoice] = useDraft<string | undefined>("choice", undefined);
  const [score, setScore] = useDraft("score", 0);
  const [attempt, setAttempt] = useDraft("listen-attempt", 0);
  const [baseCorrect, setBaseCorrect] = useDraft("listen-base", 0);
  const [initialTotal, setInitialTotal] = useDraft("listen-total", 0);
  const [missedQuestions, setMissedQuestions] = useDraft<Question[]>(
    "listen-missed",
    [],
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useDraft("finished", false);
  const cancel = useRef<() => void>(undefined);
  const question = questions[index];
  const available = Boolean(
    offlineVoice(voices, state.lang) && window.SpeechSynthesisUtterance,
  );
  const jp = state.lang === "jp";
  useEffect(() => () => cancel.current?.(), []);
  const blocked = settings.silent || !available;

  // Scope free listening to the active level by default so A1/N5 learners never receive C1/N1 items.
  const isGuidedScope = Boolean(run?.listening);
  const effectiveDecks =
    isGuidedScope || !scopedOnly
      ? decks
      : scopeDecksForLevel(state.lang, activeLevel, decks, state, {
          includeKana: false,
          preferActive: true,
        });
  const effectiveStories =
    isGuidedScope || !scopedOnly
      ? stories
      : scopeStoriesForLevel(state.lang, activeLevel, stories);
  const scopeLabel = effectiveScopeLabel(state.lang, activeLevel, false);

  const silentCards = effectiveDecks
    .flatMap((d) => d.cards)
    .filter((c) => c.meaning)
    .slice(0, 5);
  const fallback =
    run?.step && silentCards.length > 0 ? (
      <button
        className="audio-button"
        onClick={() =>
          open({
            title: "Sessiz tekrar",
            path: "/cards",
            step: run.step,
            playlist: run.playlist,
            round: { name: "Sessiz tekrar", cards: silentCards },
          })
        }
      >
        Kartlarla sessiz çalış
      </button>
    ) : null;

  function play(prompt: Prompt, rate?: SpeechRate) {
    setError("");
    cancel.current = speakOffline(
      prompt.text,
      state.lang,
      settings,
      () => setHeard(true),
      setError,
      rate,
    );
  }

  const [skipped, skip] = useDraft("skipped", false);
  function skipAudio() {
    stopSpeech();
    skip(true);
    setHeard(false);
    setError("");
    if (index + 1 === questions.length) {
      if (run) run.done = true;
      setFinished(true);
    } else setIndex(index + 1);
  }
  useEffect(() => {
    if (run?.mode === "start" && !questions.length && !blocked) start();
  }, []);
  function start() {
    if (!run || finished) {
      open({
        title: "Dinleme",
        mode: "start",
        path: "/listening",
        step: run?.step,
        listening: run?.listening,
        playlist: run?.playlist,
      });
      return;
    }
    skip(false);
    const next = makeDrill(effectiveDecks, effectiveStories, jp);
    setQuestions(next);
    setInitialTotal(next.length);
    setBaseCorrect(0);
    setAttempt(0);
    setMissedQuestions([]);
    setIndex(0);
    setScore(0);
    setChoice(undefined);
    setHeard(false);
    setError("");
    setFinished(false);
    if (settings.autoplay && !blocked) play(next[0].prompt);
  }

  async function advance() {
    if (!choice || saving) return;
    cancel.current?.();
    if (index + 1 < questions.length) {
      setIndex(index + 1);
      setChoice(undefined);
      setHeard(false);
      setError("");
      if (settings.autoplay && !blocked) play(questions[index + 1].prompt);
      return;
    }
    if (skipped) {
      if (run) run.done = true;
      setFinished(true);
      return;
    }
    const guided = Boolean(run?.step);
    const effectiveCorrect = baseCorrect + score;
    const totalTarget = initialTotal || questions.length;
    const passed =
      !guided || isPassed(effectiveCorrect, totalTarget, LESSON_PASS_PCT);
    const isFullDrill = questions.length === drillSize && !skipped;
    setSaving(true);
    const saved = await change(
      (current) => {
        const previous = current.listening[state.lang];
        return {
          ...current,
          activity: recordActivity(current.activity, state.lang),
          listening: isFullDrill
            ? {
                ...current.listening,
                [state.lang]: {
                  completed: previous.completed + 1,
                  answered: previous.answered + 5,
                  correct: previous.correct + score,
                },
              }
            : current.listening,
        };
      },
      guided && passed,
      attempt * 1000 + 999,
    );
    if (saved) setFinished(true);
    setSaving(false);
  }

  const guidedListening = Boolean(run?.step);
  const listenTotal = initialTotal || questions.length;
  const listenEffectiveCorrect = baseCorrect + score;
  const listenPassed =
    !guidedListening ||
    isPassed(listenEffectiveCorrect, listenTotal, LESSON_PASS_PCT);
  const listenAccuracy = calcAccuracy(listenEffectiveCorrect, listenTotal);

  const feedback =
    question && !finished && choice
      ? choice === question.prompt.translation
        ? "correct"
        : "incorrect"
      : undefined;

  return (
    <section
      className={
        "panel practice-panel" +
        (question && !finished ? " listening-active" : "")
      }
      data-feedback={feedback}
    >
      <h2>Çevrimdışı Dinleme Alıştırması</h2>
      {jp && <Options {...{ state, change }} />}
      {finished ? (
        guidedListening && !listenPassed && !skipped ? (
          <div className="retry-threshold-screen text-center">
            <RotateCcw size={52} color="var(--retry)" />
            <p role="status">
              <strong>Neredeyse oldu! Bir tur daha pekiştirelim</strong>
              <br />
              {listenEffectiveCorrect} / {listenTotal} doğru · %{listenAccuracy}{" "}
              doğruluk. Kilidi açmak için en az %{LESSON_PASS_PCT} gerekiyor.
            </p>
            <div className="step-chain-actions">
              <button
                className="primary"
                onClick={() => {
                  const retryPool = missedQuestions.length
                    ? missedQuestions
                    : questions;
                  setQuestions(retryPool);
                  setBaseCorrect(listenEffectiveCorrect);
                  setMissedQuestions([]);
                  setScore(0);
                  setIndex(0);
                  setChoice(undefined);
                  setHeard(false);
                  setError("");
                  setAttempt(attempt + 1);
                  setFinished(false);
                }}
              >
                Takıldıklarını Tekrar Dene <RotateCcw size={18} />
              </button>
              <button className="audio-button" onClick={() => navigate("/")}>
                Yola Dön
              </button>
            </div>
          </div>
        ) : (
        <>
          <p role="status">
            {skipped ? (
              "Bu turu puansız bitirdin."
            ) : (
              <>
                <Canvas3D burst />
                <strong>Dinleme alıştırması tamamlandı!</strong>{" "}
                {listenEffectiveCorrect}/{listenTotal} doğru
              </>
            )}
          </p>
          {onAdvance ? (
            <div className="step-chain-actions">
              {nextTitle && (
                <p className="next-step-hint">Sırada: {nextTitle}</p>
              )}
              <button className="primary" onClick={onAdvance}>
                Sıradaki Adıma Geç <ArrowRight size={18} />
              </button>
              <button className="audio-button" onClick={() => navigate("/")}>
                Yola Dön
              </button>
            </div>
          ) : (
            <>
              <button
                className="audio-button practice-emphasis"
                onClick={start}
              >
                <RotateCw size={18} /> Yeni alıştırma
              </button>
              {run?.step && (
                <button
                  className="audio-button"
                  onClick={() => navigate("/")}
                >
                  Yola Dön
                </button>
              )}
            </>
          )}
        </>
        )
      ) : (
        <>
          {blocked && (
            <p role="status" className="practice-notice">
              {settings.silent
                ? "Dinlemek için Sessiz Metro Modu’nu kapat."
                : "Bu dil için çevrimdışı ses bulunamadı. Cihazına bir ses paketi yüklemek için Ayarlar bölümüne bak."}{" "}
              <button
                type="button"
                className="link-button"
                onClick={() => navigate("/settings#audio")}
              >
                Ses ayarlarına git
              </button>
            </p>
          )}
          {(blocked || error) && fallback}
          {!question ? (
            <>
              <p>Sözcüğü veya cümleyi dinle, Türkçe karşılığını seç.</p>
              {!isGuidedScope && (
                <div
                  className="scope-toggle-row"
                  role="group"
                  aria-label="Dinleme seviye kapsamı"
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
              )}
              <button
                className="audio-button practice-emphasis"
                disabled={
                  blocked ||
                  (!effectiveStories.length &&
                    !effectiveDecks.some((d) =>
                      d.cards.some((c) => c.meaning),
                    ))
                }
                onClick={start}
              >
                <AudioLines size={18} /> Dinlemeye Başla
              </button>
            </>
          ) : (
            <>
              <div className="row">
                <strong>Türkçe karşılığını seç</strong>
                <span>
                  {index + 1} / {questions.length}
                </span>
              </div>
              <progress
                aria-label="Dinleme ilerlemesi"
                value={index + Number(!!choice)}
                max={questions.length}
              />
              <div className="practice-actions playback dock">
                <button
                  className="audio-button practice-emphasis"
                  disabled={blocked}
                  onClick={() => play(question.prompt)}
                >
                  <Volume2 size={18} />{" "}
                  {error ? "Yeniden Dene" : heard ? "Tekrar Dinle" : "Dinle"}
                </button>
                <button
                  className="audio-button"
                  disabled={blocked}
                  onClick={() => play(question.prompt, 0.75)}
                >
                  Yavaş Dinle (0.75x)
                </button>
              </div>
              {!choice && (error || blocked) && (
                <button className="audio-button" onClick={skipAudio}>
                  Sesi Atla
                </button>
              )}
              {error && !settings.silent && (
                <p role="status" className="practice-notice">
                  {error} Bu soruyu atlarsan tur puansız biter.{" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => navigate("/settings#audio")}
                  >
                    Ses ayarlarına git
                  </button>
                </p>
              )}
              <div key={index} className="grammar-choices">
                {question.options.map((option) => {
                  const mark = choice
                    ? option === question.prompt.translation
                      ? "correct"
                      : option === choice
                        ? "incorrect"
                        : undefined
                    : undefined;
                  return (
                    <button
                      key={option}
                      disabled={!heard || !!choice || blocked}
                      data-mark={mark}
                      onClick={() => {
                        stopSpeech();
                        const correct = option === question.prompt.translation;
                        triggerHaptic(
                          correct ? "correct" : "incorrect",
                          state.haptics,
                        );
                        playSfx(correct ? "correct" : "incorrect", {
                          enabled: state.sfx,
                          silent: state.audio.silent,
                        });
                        setChoice(option);
                        if (correct) {
                          setScore(score + 1);
                        } else {
                          setMissedQuestions((prev) =>
                            prev.some(
                              (q) => q.prompt.text === question.prompt.text,
                            )
                              ? prev
                              : [...prev, question],
                          );
                        }
                      }}
                    >
                      <span>{option}</span>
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
                <>
                  <div
                    role="status"
                    className="practice-notice feedback-banner"
                    data-mark={feedback}
                  >
                    <span className="feedback-banner-head">
                      <span className="feedback-icon" aria-hidden="true">
                        {choice === question.prompt.translation ? "✓" : "✕"}
                      </span>
                      <strong>
                        {choice === question.prompt.translation
                          ? "Doğru!"
                          : "Doğru cevap: " + question.prompt.translation}
                      </strong>
                    </span>
                    <p lang={jp ? "ja" : "en"}>
                      {jp &&
                      state.furigana &&
                      question.prompt.furigana &&
                      question.prompt.furigana !== question.prompt.text ? (
                        <ruby>
                          {question.prompt.text}
                          <rt>{question.prompt.furigana}</rt>
                        </ruby>
                      ) : (
                        question.prompt.text
                      )}
                    </p>
                    {jp && state.romaji && question.prompt.romaji && (
                      <small lang="ja-Latn">{question.prompt.romaji}</small>
                    )}
                    {!blocked && (
                      <div className="grammar-listen-row">
                        <button
                          type="button"
                          className="audio-button"
                          onClick={() => play(question.prompt, 0.75)}
                        >
                          <Volume2 size={16} /> Yavaş Gölgele (0.75×)
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    className="audio-button practice-emphasis advance"
                    disabled={saving}
                    onClick={() => void advance()}
                  >
                    {index + 1 === questions.length
                      ? "Sonucu Gör"
                      : "Sonraki Soru"}
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
