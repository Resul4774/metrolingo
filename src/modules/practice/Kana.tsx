import { Canvas3D } from "../../components/Canvas3D";
import { useEffect, useState } from "react";
import { ArrowRight, Sparkles, Layers, Volume2 } from "lucide-react";
import type { Sound, WritingLibrary } from "../../data";
import type { Change, State } from "../../db/storage";
import { useDraft, type Run, type Destination } from "../../engine/session";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { playSfx } from "../../engine/sfx";
import { speakOffline, stopSpeech, offlineVoice } from "../../engine/tts";
import { useAudio } from "./Audio";

const traps = ["シツ", "ソン", "ぬめ", "われね", "はほ", "さち"];
const smartMode = "Akıllı Kana Tekrarı";
const audioMode = "Ses-Harf Refleksi";
const legacyAudio = "Ses-Harf Eşleştirme";
const words = "Gerçek Kelime Okuma";
const tricky = "Tuzak Harfler";

const groupModes = [
  "Hiragana",
  "Katakana",
  tricky,
  "Dakuten",
  "Handakuten",
  "Birleşik Sesler",
  words,
] as const;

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
  navigate: (path: string) => void;
  run?: Run;
  sounds: Sound[];
  writing: WritingLibrary;
  onAdvance?: () => void;
  nextTitle?: string;
};

function isListeningMode(m: string) {
  return m === audioMode || m === legacyAudio;
}

function questions(pool: Sound[], mode: string, reverse: boolean) {
  let items: Sound[];
  if (mode === tricky) {
    items = mix(traps).flatMap((group) =>
      mix(pool.filter((s) => group.includes(s.kana))).slice(0, 1),
    );
  } else if (mode === smartMode) {
    const trapPicks = mix(traps)
      .slice(0, 4)
      .flatMap((group) =>
        mix(pool.filter((s) => group.includes(s.kana))).slice(0, 1),
      );
    const chosen = new Set(trapPicks.map((s) => s.kana));
    const extras = mix(pool.filter((s) => !chosen.has(s.kana))).slice(
      0,
      Math.max(0, 10 - trapPicks.length),
    );
    items = mix([...trapPicks, ...extras]);
  } else {
    items = mix(pool).slice(0, 10);
  }

  return items.map((item, i) => {
    const back =
      isListeningMode(mode) || (mode !== words && (reverse || i % 2 === 1));
    const answer = back ? item.kana : item.romaji;
    const group = traps.find((g) => g.includes(item.kana));
    const alternatives = mix(
      pool.filter((s) => s.romaji !== item.romaji && s.kana !== item.kana),
    );
    if (mode === tricky || mode === smartMode)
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

export function Kana({
  state,
  change,
  open,
  navigate,
  run,
  sounds,
  writing,
  onAdvance,
  nextTitle,
}: Props) {
  const base = ["hiragana", "katakana"] as const;
  const basic = base.flatMap((g, i) =>
    writing[g].map((c) => ({
      kana: c.character,
      romaji: c.romaji!,
      kind: i === 0 ? "Hiragana" : "Katakana",
    })),
  );
  function pool(m: string): Sound[] {
    if (m === "Ünite Testi")
      return [...basic, ...sounds.filter((s) => s.kind !== words)];
    if (
      isListeningMode(m) ||
      m === tricky ||
      m === smartMode ||
      m === "Hızlı Okuma"
    )
      return basic;
    return [...basic, ...sounds].filter((s) => s.kind === m);
  }
  const [selectedGroup, setSelectedGroup] = useState<string>(groupModes[0]);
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
  const listening = isListeningMode(mode);
  useEffect(() => () => stopSpeech(), []);
  useEffect(() => {
    if (!q || choice || !timed || listening) return;
    if (!left) {
      triggerHaptic("incorrect", state.haptics);
      playSfx("incorrect", {
        enabled: state.sfx,
        silent: state.audio.silent,
      });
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
        (timed && !isListeningMode(m) ? " · 8 saniye" : "") +
        (reverse ? " · Romaji → Kana" : ""),
      step: run?.step,
      playlist: run?.playlist,
    });
  }

  if (!mode)
    return (
      <section className="panel practice-panel kana-hub">
        <h2>Kana Atölyesi</h2>
        <p>Tuzak harfleri pekiştir, grup seç veya ses refleksi çalış.</p>

        <div className="kana-modes">
          <button
            className="audio-button practice-emphasis kana-mode-card"
            disabled={!pool(smartMode).length}
            onClick={() => start(smartMode)}
          >
            <Sparkles size={20} aria-hidden />
            <div>
              <strong>{smartMode}</strong>
              <small>Hiragana, Katakana ve tuzak çiftler (シ/ツ, ソ/ン)</small>
            </div>
            <ArrowRight size={18} aria-hidden />
          </button>

          <div className="kana-group-card">
            <label className="sr-only" htmlFor="kana-group-select">
              Kana grubu
            </label>
            <select
              id="kana-group-select"
              aria-label="Kana grubu"
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
            >
              {groupModes.map((g) => (
                <option key={g} value={g} disabled={!pool(g).length}>
                  {g}
                </option>
              ))}
            </select>
            <button
              className="audio-button kana-mode-card"
              disabled={!pool(selectedGroup).length}
              onClick={() => start(selectedGroup)}
            >
              <Layers size={20} aria-hidden />
              <div>
                <strong>Grup Seçerek Çalış</strong>
                <small>Seçili grup: {selectedGroup}</small>
              </div>
              <ArrowRight size={18} aria-hidden />
            </button>
          </div>

          <button
            className="audio-button kana-mode-card"
            disabled={!pool(audioMode).length}
            onClick={() => start(audioMode)}
          >
            <Volume2 size={20} aria-hidden />
            <div>
              <strong>{audioMode}</strong>
              <small>Sesi duy, doğru harfi hızlıca seç</small>
            </div>
            <ArrowRight size={18} aria-hidden />
          </button>
        </div>

        <details className="kana-options">
          <summary>Alıştırma seçenekleri</summary>
          <div className="practice-actions">
            <button
              type="button"
              className="audio-button"
              aria-pressed={timed}
              onClick={() => time(!timed)}
            >
              {timed ? "Süreli · 8 saniye" : "Süresiz"}
            </button>
            <button
              type="button"
              className="audio-button"
              aria-pressed={reverse}
              onClick={() => swap(!reverse)}
            >
              {reverse ? "Romaji → Kana" : "Kana ↔ Romaji"}
            </button>
          </div>
        </details>
      </section>
    );

  if (!q)
    return (
      <section className="panel practice-panel" data-mark="correct">
        <h2>{mode}</h2>
        {list.length ? (
          <>
            <Canvas3D burst />
            <p>
              Tur tamamlandı! {score}/{list.length} doğru
            </p>
            {onAdvance ? (
              <div className="step-chain-actions">
                {nextTitle && (
                  <p className="next-step-hint">Sırada: {nextTitle}</p>
                )}
                <button className="primary" onClick={onAdvance}>
                  Sıradaki Adım <ArrowRight size={18} />
                </button>
                <button
                  className="audio-button"
                  onClick={() => navigate("/")}
                >
                  Şimdilik bitir
                </button>
              </div>
            ) : (
              <button className="audio-button" onClick={() => start(mode)}>
                Yeniden dene
              </button>
            )}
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
              <button
                type="button"
                className="link-button"
                onClick={() => navigate("/settings#audio")}
              >
                Ses ayarlarına git
              </button>{" "}
              <button
                className="audio-button"
                onClick={() =>
                  open({
                    path: "/kana",
                    title: smartMode,
                    mode: smartMode,
                    step: run?.step,
                    playlist: run?.playlist,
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
                playSfx(correct ? "correct" : "incorrect", {
                  enabled: state.sfx,
                  silent: state.audio.silent,
                });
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
