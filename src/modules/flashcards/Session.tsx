import { Canvas3D } from "../../components/Canvas3D";
import { useDraft } from "../../engine/session";

import { useEffect, useState, useRef } from "react";
import { X, RotateCw, CheckCircle2, ArrowRight, Eye, EyeOff } from "lucide-react";
import type { Card } from "../../data";
import type { State } from "../../db/storage";
import type { Grade } from "../../engine/srs";
import { triggerHaptic } from "../../engine/haptics";
import { ListenButton, SilentToggle } from "../practice/Audio";
export type Round = { name: string; cards: Card[] };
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
  rate: (card: Card, g: Grade, index: number) => Promise<boolean>;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const [index, next] = useDraft("index", 0),
    [back, flip] = useDraft("back", false),
    [score, setScore] = useDraft("score", 0);
  const [misses, miss] = useDraft<Card[]>("misses", []);
  const [frontHint, setFrontHint] = useState(false);
  const [saving, lock] = useState(false);
  const [undo, setUndo] = useState<{ previous: State; grade: Grade }>();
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
          if (undo.grade === 1) miss(misses.slice(0, -1));
          else setScore(score - 1);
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
  const card = round.cards[index],
    jp = state.lang === "jp";
  if (!card)
    return (
      <div className="session items-center justify-center text-center">
        <Canvas3D burst />
        <CheckCircle2 size={68} color="var(--accent)" />
        <h1>Tur tamamlandı!</h1>
        <p>
          {index} kart çalıştın. {index - score} kartı tekrar işaretledin.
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
              Sıradaki Adım <ArrowRight />
            </button>
            <button className="audio-button" onClick={close}>
              Şimdilik bitir
            </button>
          </>
        ) : (
          <button className="primary" onClick={close}>
            Ana sayfaya dön <ArrowRight />
          </button>
        )}
      </div>
    );
  const kana = jp && !card.meaning;
  const hasFurigana = Boolean(card.furigana && card.front !== card.furigana);
  const hasFrontHint = Boolean(jp && !kana && (hasFurigana || card.romaji));
  async function submit(grade: Grade) {
    if (saving) return;
    triggerHaptic(grade === 1 ? "incorrect" : "correct", state.haptics);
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
    if (await rate(card, grade, index)) {
      await leaving?.finished.catch(() => {});
      setUndo({ previous: state, grade });
      if (grade === 1) miss([...misses, card]);
      if (grade > 1) setScore((n) => n + 1);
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
          {index + 1} / {round.cards.length}
        </span>
      </div>
      <progress value={index} max={round.cards.length} />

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
                  : !kana &&
                    frontHint &&
                    (state.romaji || !hasFurigana));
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
                    {showFurigana && <small lang="ja">{card.furigana}</small>}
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
                        {frontHint ? <EyeOff size={16} /> : <Eye size={16} />}
                        {frontHint ? "İpucunu Gizle" : "İpucu Göster"}
                      </button>
                    )}
                    {reverse && (
                      <>
                        {card.meaning && <h2>{card.meaning}</h2>}
                        {card.hint && (
                          <small>
                            {!jp && !card.id.startsWith("[")
                              ? "Yaklaşık okunuş · "
                              : ""}
                            {card.hint}
                          </small>
                        )}
                        <hr />
                        <p lang={jp ? "ja" : "en"}>{card.example}</p>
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

        <div className="practice-actions" key={card.id}>
          <ListenButton
            text={card.front}
            lang={state.lang}
            description="Kartı dinle"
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
