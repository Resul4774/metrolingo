import type { Lang } from "../data";

export type SpeechRate = 0.75 | 1;
export type AudioSettings = {
  silent: boolean;
  rate: SpeechRate;
  autoplay: boolean;
};
export const defaultAudio: AudioSettings = {
  silent: false,
  rate: 1,
  autoplay: false,
};

export function deviceVoices() {
  return window.speechSynthesis?.getVoices() ?? [];
}

export function offlineVoice(voices: SpeechSynthesisVoice[], lang: Lang) {
  const preferred = lang === "jp" ? ["ja-jp"] : ["en-us", "en-gb"];
  const base = lang === "jp" ? "ja" : "en";
  const candidates = voices.filter(
    (voice) => voice.localService === true && tag(voice).split("-")[0] === base,
  );
  function tag(voice: SpeechSynthesisVoice) {
    return voice.lang.toLowerCase().replaceAll("_", "-");
  }
  return (
    candidates.find(
      (voice) => voice.default && preferred.includes(tag(voice)),
    ) ??
    preferred
      .map((locale) => candidates.find((voice) => tag(voice) === locale))
      .find(Boolean) ??
    candidates.find((voice) => voice.default) ??
    candidates[0]
  );
}

let timer: number | undefined;
let active: SpeechSynthesisUtterance | undefined;

export function stopSpeech() {
  if (!active) return;
  clearTimeout(timer);
  active = undefined;
  window.speechSynthesis.cancel();
}

export function speakOffline(
  text: string,
  lang: Lang,
  settings: AudioSettings,
  onEnd: () => void,
  onError: (message: string) => void,
  rate = settings.rate,
) {
  if (settings.silent) {
    onError("Dinlemek için Sessiz Metro Modu’nu kapat.");
    return;
  }
  const voice = offlineVoice(deviceVoices(), lang);
  if (!voice || !window.SpeechSynthesisUtterance) {
    onError(
      "Bu dil için çevrimdışı cihaz sesi bulunamadı. Ses ayarlarını kontrol et.",
    );
    return;
  }
  stopSpeech();
  const utterance = new SpeechSynthesisUtterance(text);

  utterance.onend = () => {
    if (active !== utterance) return;
    clearTimeout(timer);
    active = undefined;
    onEnd();
  };
  function fail() {
    if (active !== utterance) return;
    clearTimeout(timer);
    active = undefined;
    onError("Cihaz sesi çalınamadı. Çevrimdışı ses paketini kontrol et.");
  }
  utterance.onerror = fail;
  active = utterance;
  timer = window.setTimeout(
    () => {
      if (active !== utterance) return;
      stopSpeech();
      onError(
        "Ses gecikti. Yeniden deneyebilir ya da bu soruyu puansız geçebilirsin.",
      );
    },
    Math.min(18000, 3200 + (text.length * (lang === "jp" ? 310 : 115)) / rate),
  );
  try {
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate;
    window.speechSynthesis.speak(utterance);
  } catch {
    fail();
  }
  return () => {
    if (active === utterance) stopSpeech();
  };
}

export type MediaSessionHandlers = {
  play: () => void;
  pause: () => void;
  nexttrack: () => void;
  previoustrack: () => void;
};

/**
 * Connect offline hands-free playback controls to Android Bluetooth/wired
 * earbud buttons and lock-screen media notifications via standard MediaSession.
 */
export function bindMediaSession(
  meta: { title: string; artist: string; album: string },
  playbackState: "none" | "paused" | "playing",
  handlers: MediaSessionHandlers,
): () => void {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
    return () => {};
  }
  const session = navigator.mediaSession;
  try {
    if (typeof MediaMetadata !== "undefined") {
      session.metadata = new MediaMetadata({
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
      });
    }
    session.playbackState = playbackState;
  } catch {}

  const actions = [
    "play",
    "pause",
    "nexttrack",
    "previoustrack",
  ] as const;

  for (const action of actions) {
    try {
      session.setActionHandler(action, () => handlers[action]());
    } catch {}
  }

  return () => {
    for (const action of actions) {
      try {
        session.setActionHandler(action, null);
      } catch {}
    }
    try {
      session.playbackState = "none";
    } catch {}
  };
}
