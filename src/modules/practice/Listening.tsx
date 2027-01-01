import { Canvas3D } from "../../components/Canvas3D";
import { useDraft, type Destination } from "../../engine/session";
import type { Change } from "../../db/storage";
import { useEffect, useRef, useState } from "react";
import { AudioLines, RotateCw, Volume2 } from "lucide-react";
import type { Deck } from "../../data";
import type { State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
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
}: {
  decks: Deck[];
  open: (d: Destination) => void;
  run?: import("../../engine/session").Run;
  stories: Story[];
  state: State;
  change: Change;
}) {
  const { settings, voices } = useAudio();
  const [questions, setQuestions] = useDraft<Question[]>("questions", []);
  const [index, setIndex] = useDraft("index", 0);
  const [heard, setHeard] = useDraft("heard", false);
  const [choice, setChoice] = useDraft<string | undefined>("choice", undefined);
  const [score, setScore] = useDraft("score", 0);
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
  const silentCards = decks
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
      });
      return;
    }
    skip(false);
    const next = makeDrill(decks, stories, jp);
    setQuestions(next);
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
    setSaving(true);
    const saved = await change(
      (current) => {
        const previous = current.listening[state.lang];
        return {
          ...current,
          activity: recordActivity(current.activity, state.lang),
          listening: {
            ...current.listening,
            [state.lang]: {
              completed: previous.completed + 1,
              answered: previous.answered + 5,
              correct: previous.correct + score,
            },
          },
        };
      },
      true,
      0,
    );
    if (saved) setFinished(true);
    setSaving(false);
  }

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
        <>
          <p role="status">
            {skipped ? (
              "Bu turu puansız bitirdin."
            ) : (
              <>
                <Canvas3D burst />
                <strong>Dinleme alıştırması tamamlandı!</strong> {score}/
                {questions.length} doğru
              </>
            )}
          </p>
          <button className="audio-button practice-emphasis" onClick={start}>
            <RotateCw size={18} /> Yeni alıştırma
          </button>
          {run?.step && <a href={import.meta.env.BASE_URL}>Yola dön</a>}
        </>
      ) : (
        <>
          {blocked && (
            <p role="status" className="practice-notice">
              {settings.silent
                ? "Dinlemek için Sessiz Metro Modu’nu kapat."
                : "Bu dil için çevrimdışı ses bulunamadı. Cihazına bir ses paketi yüklemek için Ayarlar bölümüne bak."}{" "}
              <a href={import.meta.env.BASE_URL + "settings#audio"}>
                Ses ayarlarına git
              </a>
            </p>
          )}
          {(blocked || error) && fallback}
          {!question ? (
            <>
              <p>Sözcüğü veya cümleyi dinle, Türkçe karşılığını seç.</p>
              <button
                className="audio-button practice-emphasis"
                disabled={
                  blocked ||
                  (!stories.length &&
                    !decks.some((d) => d.cards.some((c) => c.meaning)))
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
                  <a href={import.meta.env.BASE_URL + "settings#audio"}>
                    Ses ayarlarına git
                  </a>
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
                        setChoice(option);
                        if (correct) setScore(score + 1);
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
