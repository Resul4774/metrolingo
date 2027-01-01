import { Canvas3D } from "../../components/Canvas3D";
import { useEffect, useState } from "react";
import type { Sound, WritingLibrary } from "../../data";
import type { Change, State } from "../../db/storage";
import { useDraft, type Run, type Destination } from "../../engine/session";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { speakOffline, stopSpeech, offlineVoice } from "../../engine/tts";
import { useAudio } from "./Audio";

const traps = ["シツ", "ソン", "ぬめ", "われね", "はほ", "さち"];
const audio = "Ses-Harf Eşleştirme",
  words = "Gerçek Kelime Okuma",
  tricky = "Tuzak Harfler";
const samples = ["速", "あ", "ア", "シ ツ", "が", "ぱ", "きゃ", "ねこ", "音"];
const modes = [
  "Hızlı Okuma",
  "Hiragana",
  "Katakana",
  tricky,
  "Dakuten",
  "Handakuten",
  "Birleşik Sesler",
  words,
  audio,
];
function mix<T>(items: T[]) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[j], result[i]] = [result[i], result[j]];
  }
  return result;
}
type Props = {
  state: State;
  change: Change;
  open: (d: Destination) => void;
  run?: Run;
  sounds: Sound[];
  writing: WritingLibrary;
};
function questions(pool: Sound[], mode: string, reverse: boolean) {
  const items =
    mode === tricky
      ? mix(traps).flatMap((group) =>
          mix(pool.filter((s) => group.includes(s.kana))).slice(0, 1),
        )
      : mix(pool).slice(0, 10);
  return items.map((item, i) => {
    const back = mode === audio || (mode !== words && (reverse || i % 2 === 1));
    const answer = back ? item.kana : item.romaji;
    const group = traps.find((g) => g.includes(item.kana));
    const alternatives = mix(
      pool.filter((s) => s.romaji !== item.romaji && s.kana !== item.kana),
    );
    if (mode === tricky)
      alternatives.sort(
        (a, b) =>
          Number(group?.includes(b.kana)) - Number(group?.includes(a.kana)),
      );
    const others = [
      ...new Set(alternatives.map((s) => (back ? s.kana : s.romaji))),
    ].slice(0, 3);
    return {
      item,
      front: back ? item.romaji : item.kana,
      answer,
      choices: mix([...others, answer]),
    };
  });
}
export function Kana({ state, change, open, run, sounds, writing }: Props) {
  const base = ["hiragana", "katakana"] as const;
  const basic = base.flatMap((g, i) =>
    writing[g].map((c) => ({
      kana: c.character,
      romaji: c.romaji!,
      kind: modes[i + 1],
    })),
  );
  function pool(m: string): Sound[] {
    if (m === "Ünite Testi")
      return [...basic, ...sounds.filter((s) => s.kind !== words)];
    if ([audio, tricky, modes[0]].includes(m)) return basic;
    return [...basic, ...sounds].filter((s) => s.kind === m);
  }
  const [timed, time] = useDraft("timed", run?.timed ?? false);
  const [reverse, swap] = useDraft("reverse", run?.reverse ?? false);
  const mode = run?.mode ?? "";
  const [list] = useDraft("list", () =>
    mode ? questions(pool(mode), mode, reverse) : [],
  );
  const [index, next] = useDraft("index", 0);
  const [choice, choose] = useDraft("choice", "");
  const [score, point] = useDraft("score", 0);
  const [left, tick] = useDraft("left", 8);
  const [heard, hear] = useDraft("heard", false);
  const [error, fail] = useState("");
  const { voices, settings } = useAudio();
  const q = list[index];
  const listening = mode === audio;
  useEffect(() => () => stopSpeech(), []);
  useEffect(() => {
    if (!q || choice || !timed || listening) return;
    if (!left) {
      triggerHaptic("incorrect", state.haptics);
      choose("timeout");
      return;
    }
    const timer = setTimeout(() => tick(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [q, choice, left]);
  function start(m: string) {
    open({
      path: "/kana",
      mode: m,
      timed,
      reverse,
      title:
        m +
        (timed && m !== audio ? " · 8 saniye" : "") +
        (reverse ? " · Romaji → Kana" : ""),
      step: run?.step,
    });
  }
  if (!mode)
    return (
      <section className="panel practice-panel">
        <h2>Kana atölyesi</h2>
        <p>Harfleri tanı, sonra kelimeleri sesli oku.</p>
        <div className="practice-actions">
          <button
            className="audio-button"
            aria-pressed={timed}
            onClick={() => time(!timed)}
          >
            {timed ? "Süreli · 8 saniye" : "Süresiz"}
          </button>
          <button
            className="audio-button"
            aria-pressed={reverse}
            onClick={() => swap(!reverse)}
          >
            {reverse ? "Romaji → Kana" : "Kana ↔ Romaji"}
          </button>
        </div>
        <div className="kana-menu">
          {modes.map((m, i) => (
            <button
              className="audio-button"
              disabled={!pool(m).length}
              key={m}
              onClick={() => start(m)}
            >
              <span aria-hidden>{samples[i]}</span>
              {m}
            </button>
          ))}
        </div>
      </section>
    );
  if (!q)
    return (
      <section className="panel practice-panel" data-mark="correct">
        <h2>{mode}</h2>
        {list.length ? (
          <>
            <Canvas3D burst />
            Tur tamamlandı! {score}/{list.length} doğru
            <button className="audio-button" onClick={() => start(mode)}>
              Yeniden dene
            </button>
          </>
        ) : (
          "Bu alıştırma için gereken paket eksik."
        )}
      </section>
    );
  async function advance() {
    stopSpeech();
    if (
      index === list.length - 1 &&
      !(await change(
        (s) => ({ ...s, activity: recordActivity(s.activity, "jp") }),
        true,
        0,
      ))
    )
      return;
    next(index + 1);
    choose("");
    hear(false);
    fail("");
    tick(8);
  }
  const feedback = choice
    ? choice === q.answer
      ? "correct"
      : "incorrect"
    : undefined;
  return (
    <section
      className="panel practice-panel kana-active"
      data-feedback={feedback}
    >
      <div className="row">
        <h2>{mode}</h2>
        <b>
          {index + 1} / {list.length}
        </b>
      </div>
      <progress value={index + Number(!!choice)} max={list.length} />
      {timed && !listening && <span>{left} saniye</span>}
      {listening ? (
        <>
          <button
            className="audio-button"
            disabled={settings.silent}
            onClick={() => {
              fail("");
              speakOffline(q.item.kana, "jp", settings, () => hear(true), fail);
            }}
          >
            Dinle
          </button>
          {(error || settings.silent || !offlineVoice(voices, "jp")) && (
            <p>
              {error ||
                "Ses için sessiz modu kapatıp Japonca cihaz sesini seç."}{" "}
              <a href={import.meta.env.BASE_URL + "settings#audio"}>
                Ses ayarlarına git
              </a>{" "}
              <button
                className="audio-button"
                onClick={() =>
                  open({
                    path: "/kana",
                    title: "Hızlı Okuma",
                    mode: "Hızlı Okuma",
                    step: run?.step,
                  })
                }
              >
                Sessiz harf alıştırmasına geç
              </button>
            </p>
          )}
        </>
      ) : (
        <strong className="glyph">{q.front}</strong>
      )}
      <div className="grammar-choices">
        {q.choices.map((c) => {
          const mark = choice
            ? c === q.answer
              ? "correct"
              : c === choice
                ? "incorrect"
                : undefined
            : undefined;
          return (
            <button
              key={c}
              disabled={!!choice || (listening && !heard)}
              data-mark={mark}
              onClick={() => {
                const correct = c === q.answer;
                triggerHaptic(correct ? "correct" : "incorrect", state.haptics);
                choose(c);
                if (correct) point(score + 1);
              }}
            >
              <span>{c}</span>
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
          <div role="status" className="feedback-banner" data-mark={feedback}>
            <span className="feedback-banner-head">
              <span className="feedback-icon" aria-hidden="true">
                {choice === q.answer ? "✓" : "✕"}
              </span>
              <strong>
                {choice === q.answer
                  ? "Doğru!"
                  : choice === "timeout"
                    ? "Süren doldu."
                    : "Bir daha bakalım."}
              </strong>
            </span>{" "}
            <span>
              {q.item.kana} · {q.item.romaji}
              {q.item.meaning ? " · " + q.item.meaning : ""}
            </span>
          </div>
          <button className="audio-button practice-emphasis" onClick={advance}>
            {index + 1 === list.length ? "Sonucu Gör" : "Sonraki Soru"}
          </button>
        </>
      )}
    </section>
  );
}
