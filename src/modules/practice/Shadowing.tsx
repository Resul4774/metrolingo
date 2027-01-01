import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Headphones,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  VolumeX,
} from "lucide-react";
import type { Deck } from "../../data";
import type { Change, State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import {
  effectiveScopeLabel,
  scopeDecksForLevel,
  scopeStoriesForLevel,
} from "../../engine/scope";
import {
  bindMediaSession,
  offlineVoice,
  speakOffline,
  stopSpeech,
} from "../../engine/tts";
import {
  sentenceReading,
  sentenceRomaji,
  sentenceText,
  type Story,
} from "../reading/model";
import { VoiceMirror } from "../../components/VoiceMirror";
import { Options } from "../flashcards/Session";
import { useAudio } from "./Audio";

type ShadowItem = {
  id: string;
  text: string;
  translationTr: string;
  furigana?: string;
  romaji?: string;
  source: string;
};

type Phase = "idle" | "slow" | "pause" | "normal";

const PAUSE_MS = 2500;
const TICK_MS = 100;
const BREATH_MS = 600;

function buildShadowQueue(
  decks: Deck[],
  stories: Story[],
  jp: boolean,
): ShadowItem[] {
  const seen = new Set<string>();
  const items: ShadowItem[] = [];

  for (const story of stories) {
    for (let i = 0; i < story.sentences.length; i++) {
      const s = story.sentences[i];
      const text = sentenceText(s, jp ? "jp" : "en");
      if (!text.trim() || seen.has(text)) continue;
      seen.add(text);
      items.push({
        id: `${story.id}-${i}`,
        text,
        translationTr: s.translationTr,
        furigana: jp ? sentenceReading(s) : undefined,
        romaji: jp ? sentenceRomaji(s) : undefined,
        source: story.titleTr,
      });
    }
  }

  for (const deck of decks) {
    for (const card of deck.cards) {
      if (!card.example?.trim() || seen.has(card.example)) continue;
      seen.add(card.example);
      items.push({
        id: card.id,
        text: card.example,
        translationTr: card.translation,
        furigana: jp ? card.exampleKana : undefined,
        romaji: jp ? card.exampleRomaji : undefined,
        source: deck.name,
      });
    }
  }

  return items;
}

export function Shadowing({
  decks,
  stories,
  state,
  change,
  navigate,
  activeLevel,
}: {
  decks: Deck[];
  stories: Story[];
  state: State;
  change: Change;
  navigate: (path: string) => void;
  activeLevel: string;
}) {
  const { settings, voices } = useAudio();
  const jp = state.lang === "jp";
  const scopeLabel = effectiveScopeLabel(state.lang, activeLevel, false);

  const [scopedOnly, setScopedOnly] = useState(true);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [countdownMs, setCountdownMs] = useState(PAUSE_MS);
  const [error, setError] = useState("");
  const [completedIds, setCompletedIds] = useState<string[]>([]);

  const cancelSpeechRef = useRef<(() => void) | undefined>(undefined);
  const pauseTimerRef = useRef<number | undefined>(undefined);
  const breathTimerRef = useRef<number | undefined>(undefined);
  const runTokenRef = useRef(0);

  const voiceAvailable = Boolean(
    offlineVoice(voices, state.lang) && window.SpeechSynthesisUtterance,
  );

  const items = useMemo(() => {
    const effectiveDecks = scopedOnly
      ? scopeDecksForLevel(state.lang, activeLevel, decks, state, {
          includeKana: false,
          preferActive: true,
        })
      : decks;
    const effectiveStories = scopedOnly
      ? scopeStoriesForLevel(state.lang, activeLevel, stories)
      : stories;
    return buildShadowQueue(effectiveDecks, effectiveStories, jp);
  }, [scopedOnly, state.lang, activeLevel, decks, stories, state.progress, jp]);

  const safeIndex = items.length ? index % items.length : 0;
  const current = items[safeIndex];

  const clearAllTimers = useCallback(() => {
    runTokenRef.current += 1;
    cancelSpeechRef.current?.();
    cancelSpeechRef.current = undefined;
    stopSpeech();
    if (pauseTimerRef.current !== undefined) {
      clearInterval(pauseTimerRef.current);
      pauseTimerRef.current = undefined;
    }
    if (breathTimerRef.current !== undefined) {
      clearTimeout(breathTimerRef.current);
      breathTimerRef.current = undefined;
    }
  }, []);

  const stopPlayback = useCallback(() => {
    clearAllTimers();
    setPlaying(false);
    setPhase("idle");
    setCountdownMs(PAUSE_MS);
  }, [clearAllTimers]);

  // Reset when scope or language changes
  useEffect(() => {
    stopPlayback();
    setIndex(0);
    setError("");
  }, [state.lang, scopedOnly, activeLevel, stopPlayback]);

  // Strictly stop playback if Silent Metro Mode turns ON
  useEffect(() => {
    if (settings.silent) {
      stopPlayback();
    }
  }, [settings.silent, stopPlayback]);

  useEffect(() => () => clearAllTimers(), [clearAllTimers]);

  const completedRef = useRef(completedIds);
  completedRef.current = completedIds;

  const startCycleAt = useCallback(
    (targetIdx: number) => {
      if (!items.length) return;
      if (settings.silent) {
        setError("Dinlemek için Sessiz Metro Modu’nu kapat.");
        stopPlayback();
        return;
      }
      if (!voiceAvailable) {
        setError(
          "Bu dil için çevrimdışı cihaz sesi bulunamadı. Ses ayarlarını kontrol et.",
        );
        stopPlayback();
        return;
      }
      clearAllTimers();
      const token = runTokenRef.current;
      const wrapped = ((targetIdx % items.length) + items.length) % items.length;
      const item = items[wrapped];
      setIndex(wrapped);
      setError("");
      setPlaying(true);
      setPhase("slow");
      setCountdownMs(PAUSE_MS);

      const handleError = (msg: string) => {
        if (runTokenRef.current !== token) return;
        setError(msg);
        stopPlayback();
      };

      // Step 1: 0.75x slow playback
      cancelSpeechRef.current = speakOffline(
        item.text,
        state.lang,
        settings,
        () => {
          if (runTokenRef.current !== token) return;
          // Step 2: 2.5s visual countdown pause ("Şimdi sen tekrarla")
          setPhase("pause");
          let left = PAUSE_MS;
          setCountdownMs(left);
          pauseTimerRef.current = window.setInterval(() => {
            if (runTokenRef.current !== token) {
              clearInterval(pauseTimerRef.current);
              return;
            }
            left -= TICK_MS;
            if (left <= 0) {
              clearInterval(pauseTimerRef.current);
              pauseTimerRef.current = undefined;
              setCountdownMs(0);
              // Step 3: 1.0x normal speed playback
              setPhase("normal");
              cancelSpeechRef.current = speakOffline(
                item.text,
                state.lang,
                settings,
                () => {
                  if (runTokenRef.current !== token) return;
                  if (!completedRef.current.includes(item.id)) {
                    setCompletedIds((prev) => [...prev, item.id]);
                    void change((curr) => ({
                      ...curr,
                      activity: recordActivity(curr.activity, state.lang),
                    }));
                  }
                  // Auto-advance after a short breath gap
                  breathTimerRef.current = window.setTimeout(() => {
                    if (runTokenRef.current !== token) return;
                    startCycleAt(wrapped + 1);
                  }, BREATH_MS);
                },
                handleError,
                1,
              );
            } else {
              setCountdownMs(left);
            }
          }, TICK_MS);
        },
        handleError,
        0.75,
      );
    },
    [
      items,
      settings,
      voiceAvailable,
      state.lang,
      clearAllTimers,
      stopPlayback,
      change,
    ],
  );

  const actionsRef = useRef({
    play: () => {},
    pause: () => {},
    nexttrack: () => {},
    previoustrack: () => {},
  });
  actionsRef.current = {
    play: () => startCycleAt(safeIndex),
    pause: () => stopPlayback(),
    nexttrack: () => {
      const nextIdx = (safeIndex + 1) % Math.max(1, items.length);
      if (playing) startCycleAt(nextIdx);
      else {
        setIndex(nextIdx);
        setPhase("idle");
        setCountdownMs(PAUSE_MS);
      }
    },
    previoustrack: () => {
      const prevIdx =
        (safeIndex - 1 + Math.max(1, items.length)) % Math.max(1, items.length);
      if (playing) startCycleAt(prevIdx);
      else {
        setIndex(prevIdx);
        setPhase("idle");
        setCountdownMs(PAUSE_MS);
      }
    },
  };

  useEffect(() => {
    const title = current
      ? `${safeIndex + 1}/${items.length} · ${current.source}`
      : "Gölgeleme";
    return bindMediaSession(
      {
        title,
        artist: "MetroLingo",
        album: jp ? `Japonca · ${scopeLabel}` : `İngilizce · ${scopeLabel}`,
      },
      playing ? "playing" : "paused",
      {
        play: () => actionsRef.current.play(),
        pause: () => actionsRef.current.pause(),
        nexttrack: () => actionsRef.current.nexttrack(),
        previoustrack: () => actionsRef.current.previoustrack(),
      },
    );
  }, [current, safeIndex, items.length, jp, scopeLabel, playing]);

  const phaseLabel: Record<Phase, string> = {
    idle: "Hazır · 0.75× → 2.5 sn → 1.0×",
    slow: "1/3 · Yavaş (0.75×)",
    pause: "2/3 · Şimdi sen tekrarla",
    normal: "3/3 · Normal (1.0×)",
  };

  return (
    <section className="panel practice-panel shadowing-panel">
      <div className="row">
        <h2>
          <Headphones size={20} aria-hidden /> Eller Serbest Gölgeleme
        </h2>
        {items.length > 0 && (
          <b>
            {safeIndex + 1} / {items.length}
          </b>
        )}
      </div>
      <p className="shadowing-subtitle">
        Cümleyi 0.75× yavaş dinle, 2.5 sn içinde sesli tekrarla, sonra 1.0×
        normal hızla pekiştir. Bluetooth kulaklık tuşları (oynat / duraklat /
        sonraki / önceki) desteklenir.
      </p>

      <div
        className="scope-toggle-row"
        role="group"
        aria-label="Gölgeleme seviye kapsamı"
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

      {jp && <Options state={state} change={change} />}

      {settings.silent && (
        <div
          className="practice-notice shadowing-silent-guard"
          role="status"
          data-mark="retry"
        >
          <span className="feedback-banner-head">
            <VolumeX size={18} aria-hidden />
            <strong>Sessiz Metro Modu açık</strong>
          </span>
          <p>
            Gölgeleme modunu kulaklıkla kullanmak için sessiz modu kapatabilirsin.
          </p>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setError("");
              void change({
                ...state,
                audio: { ...state.audio, silent: false },
              });
            }}
          >
            Sessiz Modu Kapat
          </button>
        </div>
      )}

      {!settings.silent && !voiceAvailable && (
        <p role="status" className="practice-notice">
          Bu dil için çevrimdışı ses bulunamadı.{" "}
          <button
            type="button"
            className="link-button"
            onClick={() => navigate("/settings#audio")}
          >
            Ses ayarlarına git
          </button>
        </p>
      )}

      {error && !settings.silent && (
        <p role="status" className="practice-notice">
          {error}
        </p>
      )}

      {current ? (
        <div className="shadowing-card panel" data-phase={phase}>
          <div className="shadowing-phase" role="status" aria-live="polite">
            {phaseLabel[phase]}
          </div>

          {phase === "pause" && (
            <div className="shadowing-countdown">
              <strong>Şimdi sen tekrarla · {(countdownMs / 1000).toFixed(1)} sn</strong>
              <progress
                aria-label="Tekrar süresi"
                max={PAUSE_MS}
                value={PAUSE_MS - countdownMs}
              />
            </div>
          )}

          <div className="shadowing-text">
            {jp &&
              state.furigana &&
              current.furigana &&
              current.furigana !== current.text && (
                <small lang="ja">{current.furigana}</small>
              )}
            <p className="shadowing-sentence" lang={jp ? "ja" : "en"}>
              {current.text}
            </p>
            {jp && state.romaji && current.romaji && (
              <small lang="ja-Latn">{current.romaji}</small>
            )}
          </div>
          <p className="shadowing-translation">{current.translationTr}</p>
          <small className="shadowing-source">Kaynak · {current.source}</small>
        </div>
      ) : (
        <p className="practice-notice">Bu seviye için cümle yükleniyor…</p>
      )}

      <div className="shadowing-controls">
        <button
          type="button"
          className="audio-button"
          aria-label="Önceki cümle"
          disabled={!items.length}
          onClick={() => actionsRef.current.previoustrack()}
        >
          <SkipBack size={18} />
          <span>Önceki</span>
        </button>
        <button
          type="button"
          className="primary shadowing-main-btn"
          disabled={settings.silent || !voiceAvailable || !items.length}
          onClick={() =>
            playing ? stopPlayback() : startCycleAt(safeIndex)
          }
        >
          {playing ? (
            <>
              <Pause size={19} /> Duraklat
            </>
          ) : (
            <>
              <Play size={19} /> Başlat
            </>
          )}
        </button>
        <button
          type="button"
          className="audio-button"
          aria-label="Sonraki cümle"
          disabled={!items.length}
          onClick={() => actionsRef.current.nexttrack()}
        >
          <SkipForward size={18} />
          <span>Sonraki</span>
        </button>
      </div>
      <button
        type="button"
        className="audio-button shadowing-replay"
        disabled={settings.silent || !voiceAvailable || !items.length}
        onClick={() => startCycleAt(safeIndex)}
      >
        <RotateCcw size={16} /> Bu cümleyi yeniden gölgele
      </button>
      {current && (
        <VoiceMirror
          text={current.text}
          lang={state.lang}
          collapsible
          toggleLabel="Kaydet & Yan Yana Dinle"
          onStart={stopPlayback}
          haptics={state.haptics}
          sfx={state.sfx}
        />
      )}
    </section>
  );
}
