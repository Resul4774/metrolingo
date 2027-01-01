import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Sparkles, Volume2, VolumeX } from "lucide-react";
import type { Lang } from "../../data";
import type { State } from "../../db/storage";
import { playSfx } from "../../engine/sfx";
import {
  deviceVoices,
  offlineVoice,
  speakOffline,
  stopSpeech,
  type AudioSettings,
} from "../../engine/tts";

const AudioContext = createContext<{
  settings: AudioSettings;
  voices: SpeechSynthesisVoice[];
  navigate?: (path: string) => void;
} | null>(null);

export function AudioProvider({
  settings,
  navigate,
  children,
}: {
  settings: AudioSettings;
  navigate?: (path: string) => void;
  children: ReactNode;
}) {
  const [voices, setVoices] = useState(deviceVoices);
  useEffect(() => {
    const update = () => setVoices(deviceVoices());
    const engine = window.speechSynthesis;
    engine?.addEventListener("voiceschanged", update);
    update();
    return () => engine?.removeEventListener("voiceschanged", update);
  }, []);
  return (
    <AudioContext.Provider value={{ settings, voices, navigate }}>
      {children}
    </AudioContext.Provider>
  );
}

export function useAudio() {
  return useContext(AudioContext)!;
}

type SettingsProps = { state: State; change: (state: State) => void };

export function SilentToggle({ state, change }: SettingsProps) {
  return (
    <button
      className="audio-button silent-toggle"
      aria-pressed={state.audio.silent}
      onClick={() => {
        stopSpeech();
        change({
          ...state,
          audio: { ...state.audio, silent: !state.audio.silent },
        });
      }}
    >
      {state.audio.silent ? <VolumeX size={18} /> : <Volume2 size={18} />}
      Sessiz Metro Modu <span>{state.audio.silent ? "Açık" : "Kapalı"}</span>
    </button>
  );
}

export function AudioSettingsPanel({ state, change }: SettingsProps) {
  const { voices } = useAudio();
  const en = offlineVoice(voices, "en");
  const jp = offlineVoice(voices, "jp");
  return (
    <section id="audio" className="panel settings">
      <h2>Ses ve dinleme</h2>
      <SilentToggle {...{ state, change }} />
      <button
        aria-pressed={state.sfx}
        onClick={() => {
          const next = !state.sfx;
          if (next && !state.audio.silent) {
            playSfx("correct", { enabled: true, silent: false });
          }
          change({ ...state, sfx: next });
        }}
      >
        <Sparkles size={18} />
        Ses Efektleri · {state.sfx ? "Açık" : "Kapalı"}
      </button>
      {state.audio.silent && state.sfx && (
        <small>
          Sessiz Metro Modu açıkken ses efektleri otomatik olarak susturulur.
        </small>
      )}
      <button
        onClick={() =>
          change({
            ...state,
            audio: { ...state.audio, rate: state.audio.rate === 1 ? 0.75 : 1 },
          })
        }
      >
        Oynatma hızı ·{" "}
        {state.audio.rate === 1 ? "Normal (1.0x)" : "Yavaş (0.75x)"}
      </button>
      {!state.audio.silent && (
        <button
          aria-pressed={state.audio.autoplay}
          onClick={() =>
            change({
              ...state,
              audio: { ...state.audio, autoplay: !state.audio.autoplay },
            })
          }
        >
          Dinleme sorularını otomatik oynat ·{" "}
          {state.audio.autoplay ? "Açık" : "Kapalı"}
        </button>
      )}
      <div className="voice-status" aria-live="polite">
        <strong>Çevrimdışı cihaz sesleri</strong>
        <small>
          İngilizce · {en ? `${en.name} (${en.lang})` : "Bulunamadı"}
        </small>
        <small>Japonca · {jp ? `${jp.name} (${jp.lang})` : "Bulunamadı"}</small>
        {(!en || !jp) && (
          <small>
            Android’de Ayarlar → Metin okuma çıkışı → Ses verilerini yükle
            bölümünden eksik dilin çevrimdışı ses paketini indir.
          </small>
        )}
      </div>
    </section>
  );
}

export function ListenButton({
  text,
  lang,
  label = "Dinle",
  description,
}: {
  text: string;
  lang: Lang;
  label?: string;
  description?: string;
}) {
  const { settings, navigate } = useAudio();
  const [error, setError] = useState("");
  const cancel = useRef<() => void>(undefined);
  useEffect(() => {
    setError("");
    return () => cancel.current?.();
  }, [text, lang, settings.silent]);
  return (
    <span className="listen-control">
      <button
        className="audio-button"
        aria-label={description}
        disabled={settings.silent}
        onClick={() => {
          setError("");
          cancel.current = speakOffline(
            text,
            lang,
            settings,
            () => {},
            setError,
          );
        }}
      >
        <Volume2 size={17} /> {label}
      </button>
      {error && (
        <small role="status">
          {error}{" "}
          {navigate ? (
            <button
              type="button"
              className="link-button"
              onClick={() => navigate("/settings#audio")}
            >
              Ayarlar
            </button>
          ) : (
            <a href={import.meta.env.BASE_URL + "settings#audio"}>Ayarlar</a>
          )}
        </small>
      )}
    </span>
  );
}
