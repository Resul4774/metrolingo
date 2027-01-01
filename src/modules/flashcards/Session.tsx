import { Canvas3D } from "../../components/Canvas3D";
import { VoiceMirror } from "../../components/VoiceMirror";
import { useDraft } from "../../engine/session";

import { useEffect, useState, useRef } from "react";
import {
  X,
  RotateCw,
  CheckCircle2,
  ArrowRight,
  Eye,
  EyeOff,
} from "lucide-react";
import type { Card } from "../../data";
import type { State } from "../../db/storage";
import type { Grade } from "../../engine/srs";
import { triggerHaptic } from "../../engine/haptics";
import { playSfx } from "../../engine/sfx";
import { ListenButton, SilentToggle } from "../practice/Audio";

export type Round = { name: string; cards: Card[]; forceCloze?: boolean };
export type SessionItem = { card: Card; requeued?: boolean };
export type RateOptions = { isLast?: boolean; countActivity?: boolean };

export type ClozeMatch = { before: string; match: string; after: string };

const PHONETIC_HINT_DECKS = new Set([
  "daily",
  "travel",
  "work",
  "shopping",
  "time",
  "feelings",
]);

export function formatCardHint(card: Card, jp: boolean): string | undefined {
  const hint = card.hint?.trim();
  if (!hint) return undefined;
  if (jp || card.id.startsWith("[")) return hint;
  const deck = card.id.split("/")[0];
  const isPhonetic =
    PHONETIC_HINT_DECKS.has(deck) && !/^[A-ZÇĞİÖŞÜ“"]/.test(hint);
  return (isPhonetic ? "Yaklaşık okunuş · " : "İpucu · ") + hint;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildCloze(front: string, example: string): ClozeMatch | null {
  const trimmedFront = front.trim();
  const trimmedExample = example.trim();
  if (!trimmedFront || !trimmedExample) return null;

  const stripped = trimmedFront.replace(/[?!.]+$/, "").trim();
  const candidates =
    stripped && stripped !== trimmedFront
      ? [trimmedFront, stripped]
      : [trimmedFront];

  for (const candidate of candidates) {
    const escaped = escapeRegExp(candidate);
    const hasWordEdges =
      /^[A-Za-z0-9]/.test(candidate) && /[A-Za-z0-9]$/.test(candidate);
    const pattern = hasWordEdges
      ? new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, "i")
      : new RegExp(escaped, "i");
    const found = pattern.exec(trimmedExample);
    if (found) {
      return {
        before: trimmedExample.slice(0, found.index),
        match: found[0],
        after: trimmedExample.slice(found.index + found[0].length),
      };
    }
  }
  return null;
}

export function Options({
  state,
  change,
}: {
  state: State;
  change: (s: State) => void;
}) {
  return (
    <div className="options flex gap-2">
      {(["furigana", "romaji"] as const).map((key) => (
        <button
          key={key}
          aria-pressed={state[key]}
          onClick={() => change({ ...state, [key]: !state[key] })}
        >
          {key === "romaji" ? "Romaji" : "Furigana"} ·{" "}
          {state[key] ? "Açık" : "Kapalı"}
        </button>
      ))}
    </div>
  );
}

const grades = [1, 3, 4, 5] as const;

type UndoSnapshot = {
  previous: State;
  grade: Grade;
  prevItems: SessionItem[];
  prevRequeueCounts: Record<string, number>;
  prevCountedIds: string[];
  prevMisses: Card[];
  prevScore: number;
};

export function Session({
  round,
  state,
  close,
  change,
  rate,
  undoRating,
  retry,
  onAdvance,
  nextTitle,
}: {
  round: Round;
  state: State;
  close: () => void;
  change: (s: State) => void;
  retry: (r: Round) => void;
  undoRating: (previous: State, turn: number) => Promise<boolean>;
  rate: (
    card: Card,
    g: Grade,
    index: number,
    opts?: RateOptions,
  ) => Promise<boolean>;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const [items, setItems] = useDraft<SessionItem[]>("items", () =>
    round.cards.map((card) => ({ card })),
  );
  const [requeueCounts, setRequeueCounts] = useDraft<Record<string, number>>(
    "requeueCounts",
    {},
  );
  const [countedIds, setCountedIds] = useDraft<string[]>("countedIds", []);
  const [index, next] = useDraft("index", 0),
    [back, flip] = useDraft("back", false),
    [score, setScore] = useDraft("score", 0);
  const [misses, miss] = useDraft<Card[]>("misses", []);
  const [frontHint, setFrontHint] = useState(false);
  const [saving, lock] = useState(false);
  const [undo, setUndo] = useState<UndoSnapshot>();

  useEffect(() => {
    setFrontHint(false);
  }, [index]);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(undefined), 5000);
    return () => clearTimeout(timer);
  }, [undo]);

  const undoButton = undo && state.revision === undo.previous.revision + 1 && (
    <button
      disabled={saving}
      className="audio-button undo"
      onClick={async () => {
        lock(true);
        if (await undoRating(undo.previous, index - 1)) {
          setItems(undo.prevItems);
          setRequeueCounts(undo.prevRequeueCounts);
          setCountedIds(undo.prevCountedIds);
          miss(undo.prevMisses);
          setScore(undo.prevScore);
          flip(true);
          next(index - 1);
        }
        setUndo(undefined);
        lock(false);
      }}
    >
      Puanı geri al
    </button>
  );

  const stack = useRef<HTMLDivElement>(null);
  const item = items[index];
  const card = item?.card;
  const jp = state.lang === "jp";

  if (!card)
    return (
      <div className="session items-center justify-center text-center">
        <Canvas3D burst />
        <CheckCircle2 size={68} color="var(--accent)" />
        <h1>Tur tamamlandı!</h1>
        <p>
          {round.cards.length} kart çalıştın. {misses.length} kartı tekrar
          işaretledin.
        </p>
        {nextTitle && <p className="next-step-hint">Sırada: {nextTitle}</p>}
        {undoButton}
        {misses.length > 0 && (
          <button
            className="audio-button"
            onClick={() => retry({ name: "Takıldığın kartlar", cards: misses })}
          >
            Takıldığın {misses.length} kartı yeniden dene
          </button>
        )}
        {onAdvance ? (
          <>
            <button className="primary" onClick={onAdvance}>
              Sıradaki Adıma Geç <ArrowRight />
            </button>
            <button className="audio-button" onClick={close}>
              Yola Dön
            </button>
          </>
        ) : (
          <button className="primary" onClick={close}>
            Yola Dön <ArrowRight />
          </button>
        )}
      </div>
    );

  const kana = jp && !card.meaning;
  const hasFurigana = Boolean(card.furigana && card.front !== card.furigana);
  const hasFrontHint = Boolean(jp && !kana && (hasFurigana || card.romaji));
  const reps = state.progress[card.id]?.reps ?? 0;
  const cloze =
    !jp && (round.forceCloze || reps >= 2)
      ? buildCloze(card.front, card.example)
      : null;

  async function submit(grade: Grade) {
    if (saving) return;
    const isCorrect = grade > 1;
    triggerHaptic(isCorrect ? "correct" : "incorrect", state.haptics);
    playSfx(isCorrect ? "correct" : "incorrect", {
      enabled: state.sfx,
      silent: state.audio.silent,
    });

    const prevItems = items;
    const prevRequeueCounts = requeueCounts;
    const prevCountedIds = countedIds;
    const prevMisses = misses;
    const prevScore = score;

    const countActivity = !countedIds.includes(card.id);
    const currentRequeues = requeueCounts[card.id] ?? 0;
    const shouldRequeue = grade === 1 && currentRequeues < 2;
    const nextItems = [...items];
    if (shouldRequeue) {
      const insertAt = Math.min(nextItems.length, index + 4);
      nextItems.splice(insertAt, 0, { card, requeued: true });
    }
    const isLast = index + 1 === nextItems.length;

    lock(true);
    const leaving = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? undefined
      : stack.current?.animate(
          [
            { transform: "none" },
            { transform: "translateX(65%) rotate(9deg)", opacity: 0 },
          ],
          { duration: 165, easing: "ease-in" },
        );
    if (await rate(card, grade, index, { isLast, countActivity })) {
      await leaving?.finished.catch(() => {});
      setUndo({
        previous: state,
        grade,
        prevItems,
        prevRequeueCounts,
        prevCountedIds,
        prevMisses,
        prevScore,
      });
      setItems(nextItems);
      if (shouldRequeue) {
        setRequeueCounts({
          ...requeueCounts,
          [card.id]: currentRequeues + 1,
        });
      }
      if (countActivity) {
        setCountedIds([...countedIds, card.id]);
      }
      if (grade === 1 && !misses.some((m) => m.id === card.id)) {
        miss([...misses, card]);
      }
      if (grade > 1 && countActivity) {
        setScore((n) => n + 1);
      }
      flip(false);
      next((i) => i + 1);
    }
    lock(false);
  }

  return (
    <div className="session study card-session">
      <div className="row">
        <button
          aria-label="Turu bitir"
          className="square"
          disabled={saving}
          onClick={close}
        >
          <X />
        </button>
        <strong>{round.name}</strong>
        <span>
          {index + 1} / {items.length}
        </span>
      </div>
      <progress value={index} max={items.length} />

      {jp && <Options state={state} change={change} />}
      <div key={index} className="stack">
        <div
          ref={stack}
          className="tilt"
          onPointerMove={(e) => {
            if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
            const box = e.currentTarget.parentElement!.getBoundingClientRect();
            e.currentTarget.style.transform =
              "rotateX(" +
              (0.5 - (e.clientY - box.top) / box.height) * 6 +
              "deg) rotateY(" +
              ((e.clientX - box.left) / box.width - 0.5) * 7 +
              "deg)";
          }}
          onPointerCancel={(e) => (e.currentTarget.style.transform = "")}
          onPointerLeave={(e) => (e.currentTarget.style.transform = "")}
          onPointerUp={(e) => (e.currentTarget.style.transform = "")}
        >
          <div className="flipper" data-back={back}>
            {[false, true].map((reverse) => {
              // On Japanese N5–N1 card fronts, hide Furigana & Romaji by default to prevent spoilers.
              // Keep full Furigana & Romaji on the back (respecting user toggles), or on the front when toggled via "İpucu Göster".
              const showFurigana =
                hasFurigana &&
                (reverse
                  ? state.furigana
                  : frontHint && (state.furigana || !state.romaji));
              const showRomaji =
                Boolean(card.romaji) &&
                (reverse
                  ? state.romaji
                  : !kana && frontHint && (state.romaji || !hasFurigana));
              return (
                <div
                  key={String(reverse)}
                  aria-hidden={reverse !== back}
                  inert={reverse !== back}
                  className="flash panel"
                  onClick={(e) => {
                    if (!saving) {
                      e.currentTarget.scrollTop = 0;
                      flip(!back);
                    }
                  }}
                >
                  <div className={reverse === back ? "face" : "inactive"}>
                    {!reverse && item.requeued && (
                      <span className="requeue-badge">
                        Tekrar · Pekiştirme
                      </span>
                    )}
                    {!reverse && cloze ? (
                      <>
                        <span className="cloze-tag">Boşluğu doldur</span>
                        <p className="cloze-sentence" lang="en">
                          {cloze.before}
                          <span className="cloze-blank" aria-label="boşluk">
                            _____
                          </span>
                          {cloze.after}
                        </p>
                        {card.meaning && (
                          <small className="cloze-hint">
                            İpucu · {card.meaning}
                          </small>
                        )}
                      </>
                    ) : (
                      <>
                        {showFurigana && (
                          <small lang="ja">{card.furigana}</small>
                        )}
                        <strong
                          className={kana ? "kana" : ""}
                          lang={jp ? "ja" : "en"}
                        >
                          {card.front}
                        </strong>
                        {showRomaji && <p lang="ja-Latn">{card.romaji}</p>}
                        {!reverse && hasFrontHint && (
                          <button
                            type="button"
                            className="audio-button front-hint-toggle"
                            aria-pressed={frontHint}
                            onClick={(e) => {
                              e.stopPropagation();
                              setFrontHint((v) => !v);
                            }}
                          >
                            {frontHint ? (
                              <EyeOff size={16} />
                            ) : (
                              <Eye size={16} />
                            )}
                            {frontHint ? "İpucunu Gizle" : "İpucu Göster"}
                          </button>
                        )}
                      </>
                    )}
                    {reverse && (
                      <>
                        {card.meaning && <h2>{card.meaning}</h2>}
                        {formatCardHint(card, jp) && (
                          <small>{formatCardHint(card, jp)}</small>
                        )}
                        <hr />
                        {cloze ? (
                          <p lang="en">
                            {cloze.before}
                            <mark className="cloze-highlight">
                              {cloze.match}
                            </mark>
                            {cloze.after}
                          </p>
                        ) : (
                          <p lang={jp ? "ja" : "en"}>{card.example}</p>
                        )}
                        {state.furigana &&
                          card.exampleKana &&
                          card.example !== card.exampleKana && (
                            <small lang="ja">{card.exampleKana}</small>
                          )}
                        {state.romaji && card.exampleRomaji && (
                          <small lang="ja-Latn">{card.exampleRomaji}</small>
                        )}
                        <small>{card.translation}</small>
                      </>
                    )}
                  </div>
                  <span>
                    <RotateCw size={17} />
                    {reverse ? "Ön yüzü göster" : "Cevabı görmek için dokun"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="dock card-dock">
        <SilentToggle {...{ state, change }} />

        <div className="practice-actions" key={`${card.id}-${index}`}>
          <ListenButton
            text={cloze && !back ? card.example.replace(cloze.match, "...") : card.front}
            lang={state.lang}
            description={cloze && !back ? "Cümleyi dinle" : "Kartı dinle"}
          />
          {!back && undoButton}
          {back && (
            <ListenButton
              text={card.example}
              lang={state.lang}
              label="Örneği Dinle"
            />
          )}
        </div>
        {back && (
          <VoiceMirror
            text={card.example || card.front}
            lang={state.lang}
            collapsible
            toggleLabel="Sesli Söyle"
            haptics={state.haptics}
            sfx={state.sfx}
          />
        )}
        {back ? (
          <div className="ratings">
            {grades.map((g, i) => (
              <button key={g} disabled={saving} onClick={() => submit(g)}>
                {["Tekrar", "Zor", "İyi", "Kolay"][i]}
              </button>
            ))}
          </div>
        ) : (
          <button className="primary" onClick={() => flip(true)}>
            Cevabı Göster <RotateCw size={20} />
          </button>
        )}
      </div>
    </div>
  );
}
