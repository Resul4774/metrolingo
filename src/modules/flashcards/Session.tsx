import { useDraft, type Destination } from "../../engine/session";
import type { Change } from "../../db/storage";
import { useState } from "react";
import { X, RotateCw, CheckCircle2, ArrowRight } from "lucide-react";
import type { Card } from "../../data";
import type { State } from "../../db/storage";
import type { Grade } from "../../engine/srs";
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
  retry,
}: {
  round: Round;
  state: State;
  close: () => void;
  change: (s: State) => void;
  retry: (r: Round) => void;
  rate: (card: Card, g: Grade, index: number) => Promise<boolean>;
}) {
  const [index, next] = useDraft("index", 0),
    [back, flip] = useDraft("back", false),
    [score, setScore] = useDraft("score", 0);
  const [misses, miss] = useDraft<Card[]>("misses", []);
  const [saving, lock] = useState(false);
  const card = round.cards[index],
    jp = state.lang === "jp";
  if (!card)
    return (
      <div className="session items-center justify-center text-center">
        <CheckCircle2 size={68} color="var(--accent)" />
        <h1>Tur tamamlandı!</h1>
        <p>
          {index} kart çalıştın. {index - score} kartı tekrar işaretledin.
        </p>
        {misses.length > 0 && (
          <button
            className="audio-button"
            onClick={() => retry({ name: "Takıldığın kartlar", cards: misses })}
          >
            Takıldığın {misses.length} kartı yeniden dene
          </button>
        )}
        <button className="primary" onClick={close}>
          Ana sayfaya dön <ArrowRight />
        </button>
      </div>
    );
  const kana = jp && !card.meaning;
  async function submit(grade: Grade) {
    if (saving) return;
    lock(true);
    if (await rate(card, grade, index)) {
      if (grade === 1) miss([...misses, card]);
      if (grade > 1) setScore((n) => n + 1);
      flip(false);
      next((i) => i + 1);
    }
    lock(false);
  }
  return (
    <div className="session">
      <div className="row">
        <button aria-label="Turu bitir" className="square" onClick={close}>
          <X />
        </button>
        <strong>{round.name}</strong>
        <span>
          {index + 1} / {round.cards.length}
        </span>
      </div>
      <progress value={index} max={round.cards.length} />
      <SilentToggle {...{ state, change }} />
      {jp && <Options state={state} change={change} />}
      <button className="flash panel" onClick={() => flip(!back)}>
        <div key={String(back)} className="face">
          {state.furigana && card.furigana && card.front !== card.furigana && (
            <small lang="ja">{card.furigana}</small>
          )}
          <strong className={kana ? "kana" : ""} lang={jp ? "ja" : "en"}>
            {card.front}
          </strong>
          {(!kana || back) && state.romaji && card.romaji && (
            <p>{card.romaji}</p>
          )}
          {back && (
            <>
              {card.meaning && <h2>{card.meaning}</h2>}
              {card.hint && (
                <small>
                  {!jp && !card.id.startsWith("[") ? "Yaklaşık okunuş · " : ""}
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
          {back ? "Ön yüzü göster" : "Cevabı görmek için dokun"}
        </span>
      </button>
      <div className="practice-actions" key={card.id}>
        <ListenButton
          text={card.front}
          lang={state.lang}
          description="Kartı dinle"
        />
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
            <button key={g} onClick={() => submit(g)}>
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
  );
}
