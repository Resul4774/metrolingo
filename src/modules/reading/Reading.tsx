import { useFilter } from "../../components/Filter";
import { Canvas3D } from "../../components/Canvas3D";
import { useDraft, type Destination } from "../../engine/session";
import type { Change } from "../../db/storage";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Check,
  ChevronRight,
  Clock3,
  Languages,
  RotateCcw,
  X,
} from "lucide-react";
import type { State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { playSfx } from "../../engine/sfx";
import { isPassed, STORY_PASS_PCT } from "../../engine/thresholds";
import { Options } from "../flashcards/Session";
import { ListenButton } from "../practice/Audio";
import {
  sentenceText,
  vocabularyCard,
  type Sentence,
  type Story,
  type Token,
} from "./model";
import "./reading.css";

export function Reading({
  stories,
  state,
  change,
  storyId,
  open,
  back: close,
  guided = false,
  onAdvance,
  nextTitle,
}: {
  stories: Story[];
  state: State;
  change: Change;
  storyId?: string;
  open: (d: Destination) => void;
  back: () => void;
  guided?: boolean;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const search = useFilter("Hikâye, seviye veya süre ara");
  const [unread, toggle] = useState(false);
  const selected = stories.find((s) => s.id === storyId);
  if (selected)
    return (
      <Reader
        {...{
          story: selected,
          state,
          change,
          close,
          guided,
          onAdvance,
          nextTitle,
        }}
      />
    );
  return (
    <section aria-labelledby="reading-heading">
      <h1 id="reading-heading" className="sr-only">
        Okuma
      </h1>
      <div className="story-filter">
        {search.bar}
        <button
          className="audio-button"
          aria-pressed={unread}
          onClick={() => toggle(!unread)}
        >
          Okunmadı
        </button>
      </div>
      <ul className="story-library">
        {stories.map((story) => {
          const result = state.reading.stories[story.id];
          if (
            (unread && result) ||
            !search.matches(
              story.title,
              story.titleTr,
              story.level,
              story.readTime,
            )
          )
            return null;
          return (
            <li key={story.id}>
              <button
                className="panel story-tile"
                id={`story-${story.id}`}
                onClick={() =>
                  open({
                    path: "/reading",
                    story: story.id,
                    title: story.titleTr,
                  })
                }
              >
                <div>
                  <StoryMeta story={story} />
                  <strong lang={state.lang === "jp" ? "ja" : "en"}>
                    {story.title}
                  </strong>
                  <small>{story.titleTr}</small>
                  {result && (
                    <span className="story-completed">
                      <Check size={16} /> Tamamlandı · {result.score}/
                      {story.questions.length} doğru
                    </span>
                  )}
                </div>
                <ChevronRight aria-hidden size={20} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function StoryMeta({ story }: { story: Story }) {
  return (
    <span className="story-meta">
      <b>{story.level}</b>
      <Clock3 aria-hidden size={15} /> {story.readTime}
    </span>
  );
}

type Selection = { sentence: number; token: number };

function Reader({
  story,
  state,
  change,
  close,
  guided,
  onAdvance,
  nextTitle,
}: {
  story: Story;
  state: State;
  change: Change;
  close: () => void;
  guided: boolean;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const [size, resize] = useDraft("size", 19);
  const [last, mark] = useDraft("sentence", 0);
  const jump = (i: number) =>
    document
      .querySelectorAll(".story-text li")
      [i]?.scrollIntoView({ block: "center" });
  const [visible, setVisible] = useDraft<number[]>("visible", []);
  const [selected, select] = useState<Selection>();
  const [answers, setAnswers] = useDraft<number[]>("answers", []);
  const [attempt, setAttempt] = useDraft("story-attempt", 0);
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useDraft("finished", false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (last) requestAnimationFrame(() => jump(last));
    else window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  const jp = state.lang === "jp";
  const preferenceKey = "reading/" + state.epoch + "/" + story.level;
  const [preferences, prefer] = useState<Pick<State, "furigana" | "romaji">>(
    () => {
      try {
        const stored = JSON.parse(
          localStorage.getItem(preferenceKey) ?? "null",
        );
        if (
          typeof stored?.furigana === "boolean" &&
          typeof stored.romaji === "boolean"
        )
          return { furigana: stored.furigana, romaji: stored.romaji };
      } catch {}
      return { furigana: state.furigana, romaji: state.romaji };
    },
  );
  const readingState = { ...state, ...preferences };
  function setOptions({ furigana, romaji }: State) {
    prefer({ furigana, romaji });
    try {
      localStorage.setItem(preferenceKey, JSON.stringify({ furigana, romaji }));
    } catch {}
  }
  const allVisible = visible.length === story.sentences.length;
  const score = answers.filter(
    (answer, i) => answer === story.questions[i].answer,
  ).length;

  async function answer(choice: number) {
    if (saving || finished) return;
    const question = story.questions[answers.length];
    if (question) {
      triggerHaptic(
        choice === question.answer ? "correct" : "incorrect",
        state.haptics,
      );
      playSfx(choice === question.answer ? "correct" : "incorrect", {
        enabled: state.sfx,
        silent: state.audio.silent,
      });
    }
    const next = [...answers, choice];
    if (next.length < story.questions.length) {
      setAnswers(next);
      return;
    }
    setSaving(true);
    const score = next.filter(
      (value, i) => value === story.questions[i].answer,
    ).length;
    const passed =
      !guided || isPassed(score, story.questions.length, STORY_PASS_PCT);
    const saved = await change(
      (current) => ({
        ...current,
        activity: recordActivity(current.activity, state.lang),
        reading: {
          ...current.reading,
          stories: {
            ...current.reading.stories,
            [story.id]: { completed: true, score },
          },
        },
      }),
      !guided || passed,
      attempt * 1000 + 999,
    );
    setSaving(false);
    if (saved) {
      setAnswers(next);
      setFinished(true);
    }
  }
  const storyPassed =
    !guided || isPassed(score, story.questions.length, STORY_PASS_PCT);

  return (
    <article className="story-reader">
      <div className="row reader-tools">
        <button className="story-control" onClick={close}>
          <ArrowLeft size={18} /> {guided ? "Yola dön" : "Hikâyelere dön"}
        </button>
        <button
          className="audio-button"
          disabled={size <= 17}
          onClick={() => resize(size - 2)}
        >
          A-
        </button>
        <button
          className="audio-button"
          disabled={size >= 27}
          onClick={() => resize(size + 2)}
        >
          A+
        </button>
      </div>
      <header>
        <StoryMeta story={story} />
        <h1 ref={heading} tabIndex={-1} lang={jp ? "ja" : "en"}>
          {story.title}
        </h1>
        <p>
          <strong>{story.titleTr}</strong>
        </p>
        <p>{story.contextTr}</p>
      </header>
      {jp && <Options state={readingState} change={setOptions} />}
      <div className="row">
        <button className="story-control" onClick={() => jump(last)}>
          Son cümle · {last + 1}
        </button>
        <button
          className="story-control"
          onClick={() =>
            document.querySelector(".story-quiz")?.scrollIntoView()
          }
        >
          Sorular
        </button>
      </div>
      <p className="story-help">Anlamını görmek için bir sözcüğe dokun.</p>
      <button
        className="story-control"
        onClick={() =>
          setVisible(allVisible ? [] : story.sentences.map((_, i) => i))
        }
      >
        <Languages size={18} /> Tüm Çevirileri {allVisible ? "Gizle" : "Göster"}
      </button>
      <ol className="panel story-text">
        {story.sentences.map((sentence, i) => (
          <li key={i} data-current={last === i} onClick={() => mark(i)}>
            <p
              style={{ fontSize: size }}
              className="story-line"
              lang={jp ? "ja" : "en"}
            >
              {sentence.tokens.map((token, j) => (
                <span key={j} className="story-chunk">
                  <button
                    className="story-token"
                    aria-haspopup="dialog"
                    aria-label={token.surface}
                    data-selected={
                      selected?.sentence === i && selected.token === j
                    }
                    onClick={() => select({ sentence: i, token: j })}
                  >
                    <TokenText
                      token={token}
                      state={readingState}
                      ending={
                        j === sentence.tokens.length - 1 ? sentence.ending : ""
                      }
                    />
                  </button>
                </span>
              ))}
            </p>
            <ListenButton
              lang={state.lang}
              text={sentenceText(sentence, state.lang)}
              description={`${i + 1}. cümleyi dinle`}
            />
            <button
              className="story-translation"
              aria-expanded={visible.includes(i)}
              aria-controls={`translation-${i}`}
              aria-label={`${i + 1}. cümle çevirisini ${visible.includes(i) ? "gizle" : "göster"}`}
              onClick={() =>
                setVisible((current) =>
                  current.includes(i)
                    ? current.filter((index) => index !== i)
                    : [...current, i],
                )
              }
            >
              {visible.includes(i) ? "Çeviriyi gizle" : "Çeviriyi göster"}
            </button>
            <p
              className="story-tr"
              id={`translation-${i}`}
              hidden={!visible.includes(i)}
            >
              {sentence.translationTr}
            </p>
          </li>
        ))}
      </ol>
      <section className="story-quiz" aria-labelledby="story-quiz-heading">
        <h2 id="story-quiz-heading">Okuduğunu Anlama</h2>
        {story.questions.map((question, i) => {
          if (i > answers.length) return null;
          const chosen = answers[i];
          const feedback =
            chosen === undefined
              ? undefined
              : chosen === question.answer
                ? "correct"
                : "incorrect";
          return (
            <fieldset
              className="panel story-question"
              key={i}
              data-feedback={feedback}
            >
              <legend>
                {i + 1}. {question.promptTr}
              </legend>
              {question.optionsTr.map((option, j) => {
                const result =
                  chosen === undefined
                    ? undefined
                    : j === question.answer
                      ? "correct"
                      : j === chosen
                        ? "incorrect"
                        : undefined;
                return (
                  <button
                    key={option}
                    disabled={chosen !== undefined || saving}
                    data-result={result}
                    onClick={() => void answer(j)}
                  >
                    <span>{option}</span>
                    {result && (
                      <span className="feedback-badge" aria-hidden="true">
                        {result === "correct" ? "✓" : "✕"}
                      </span>
                    )}
                  </button>
                );
              })}
              {chosen !== undefined && (
                <p
                  role="status"
                  className="feedback-banner"
                  data-mark={feedback}
                >
                  <span className="feedback-banner-head">
                    <span className="feedback-icon" aria-hidden="true">
                      {chosen === question.answer ? "✓" : "✕"}
                    </span>
                    <strong>
                      {chosen === question.answer
                        ? "Doğru!"
                        : "Bir daha bakalım."}
                    </strong>
                  </span>{" "}
                  {question.feedbackTr}
                  {chosen !== question.answer && (
                    <button
                      className="story-control"
                      onClick={() =>
                        document
                          .querySelectorAll(".story-text li")
                          [question.evidence - 1]?.scrollIntoView({
                            block: "center",
                          })
                      }
                    >
                      {question.evidence}. cümleye dön
                    </button>
                  )}
                </p>
              )}
            </fieldset>
          );
        })}
        {finished && (
          storyPassed ? (
            <div className="panel story-result" role="status">
              <Canvas3D burst />
              <Check aria-hidden size={20} />
              <strong>
                Hikâye tamamlandı! {score}/{story.questions.length} doğru
              </strong>
            </div>
          ) : (
            <div
              className="panel feedback-banner retry-threshold-screen"
              data-mark="retry"
              role="status"
            >
              <span className="feedback-banner-head">
                <RotateCcw size={20} color="var(--retry)" aria-hidden />
                <strong>Neredeyse oldu! Bir tur daha pekiştirelim</strong>
              </span>
              <p>
                {score}/{story.questions.length} doğru. Hikâye adımını geçip
                kilidi açmak için en az 2 doğru gerekiyor.
              </p>
            </div>
          )
        )}
        {finished && !storyPassed && (
          <div className="step-chain-actions">
            <button
              className="primary"
              onClick={() => {
                setAnswers([]);
                setFinished(false);
                setAttempt(attempt + 1);
              }}
            >
              Takıldıklarını Tekrar Dene <RotateCcw size={18} />
            </button>
            <button className="audio-button" onClick={close}>
              Yola Dön
            </button>
          </div>
        )}
        {finished && storyPassed && onAdvance && (
          <div className="step-chain-actions">
            {nextTitle && <p className="next-step-hint">Sırada: {nextTitle}</p>}
            <button className="primary" onClick={onAdvance}>
              Sıradaki Adıma Geç <ArrowRight size={20} />
            </button>
            <button className="audio-button" onClick={close}>
              Yola Dön
            </button>
          </div>
        )}
        {finished && storyPassed && !onAdvance && guided && (
          <button className="primary" onClick={close}>
            Yola Dön
          </button>
        )}
      </section>
      {selected && (
        <WordSheet
          state={readingState}
          change={change}
          sentence={story.sentences[selected.sentence]}
          token={story.sentences[selected.sentence].tokens[selected.token]}
          close={() => select(undefined)}
        />
      )}
    </article>
  );
}

function TokenText({
  token,
  state,
  ending,
}: {
  token: Token;
  state: State;
  ending?: string;
}) {
  const jp = state.lang === "jp";
  return (
    <>
      {jp && state.furigana && token.reading ? (
        <ruby>
          {token.surface}
          <rt>{token.reading}</rt>
        </ruby>
      ) : (
        token.surface
      )}
      {ending}
      {jp && state.romaji && token.romaji && (
        <small lang="ja-Latn">{token.romaji}</small>
      )}
    </>
  );
}

function WordSheet({
  token,
  sentence,
  state,
  change,
  close,
}: {
  token: Token;
  sentence: Sentence;
  state: State;
  change: Change;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const sheet = dialog.current!;
    sheet.showModal();
    const token = document.querySelector(".story-token[data-selected=true]");
    const top = token?.getBoundingClientRect().top;
    const offset = window.scrollY;
    if (top !== undefined)
      window.scrollBy(
        0,
        top - Math.max(12, sheet.getBoundingClientRect().top / 2 - 32),
      );
    return () => {
      sheet.close();
      window.scrollTo(0, offset);
    };
  }, []);
  const { lang, reading } = state;
  const card = vocabularyCard(lang, sentence, token);
  const saved = Boolean(reading.vocabulary[lang][card.id]);

  async function add() {
    if (saved || saving) return;
    setSaving(true);
    await change((current) => ({
      ...current,
      reading: {
        ...current.reading,
        vocabulary: {
          ...current.reading.vocabulary,
          [lang]: { ...current.reading.vocabulary[lang], [card.id]: card },
        },
      },
    }));
    setSaving(false);
  }

  return (
    <dialog
      className="word-sheet"
      ref={dialog}
      onClose={close}
      aria-labelledby="word-heading"
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="word-sheet-content">
        <button
          className="square"
          aria-label="Sözcük kartını kapat"
          autoFocus
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <h2 id="word-heading" lang={lang === "jp" ? "ja" : "en"}>
          <TokenText {...{ token, state }} />
        </h2>
        <p className="word-meaning">{token.meaningTr}</p>
        <p className="word-note">{token.note}</p>
        <button
          className="primary"
          disabled={saving || saved}
          onClick={() => void add()}
        >
          {saved ? <Check size={20} /> : <BookmarkPlus size={20} />}
          <span aria-live="polite">
            {saved ? "Kaydedildi" : "Desteme Ekle"}
          </span>
        </button>
      </div>
    </dialog>
  );
}
