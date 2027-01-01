import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Play, Square, Volume2, X } from "lucide-react";
import type { Lang } from "../data";
import { triggerHaptic } from "../engine/haptics";
import { playSfx } from "../engine/sfx";
import {
  offlineVoice,
  speakOffline,
  stopSpeech,
  type SpeechRate,
} from "../engine/tts";
import { useAudio } from "../modules/practice/Audio";

type MirrorPhase =
  | "idle"
  | "model"
  | "recording"
  | "compare-model"
  | "compare-pause"
  | "compare-user";

const MAX_RECORD_MS = 4000;
const TICK_MS = 80;
const COMPARE_PAUSE_MS = 500;
const RING_RADIUS = 20;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function pickMimeType(): string | undefined {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return undefined;
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function isRecordingSupported(): boolean {
  return (
    typeof MediaRecorder !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

export function VoiceMirror({
  text,
  lang,
  collapsible = true,
  toggleLabel = "Sesli Söyle",
  onStart,
  haptics = true,
  sfx = true,
}: {
  text: string;
  lang: Lang;
  collapsible?: boolean;
  toggleLabel?: string;
  onStart?: () => void;
  haptics?: boolean;
  sfx?: boolean;
}) {
  const { settings, voices } = useAudio();
  const [open, setOpen] = useState(!collapsible);
  const [rate, setRate] = useState<SpeechRate>(settings.rate);
  const [phase, setPhase] = useState<MirrorPhase>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [hasRecording, setHasRecording] = useState(false);
  const [error, setError] = useState("");
  const [micUnsupported, setMicUnsupported] = useState(
    () => !isRecordingSupported(),
  );

  const blobUrlRef = useRef<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cancelSpeechRef = useRef<(() => void) | undefined>(undefined);
  const recordTimerRef = useRef<number | undefined>(undefined);
  const recordStopTimeoutRef = useRef<number | undefined>(undefined);
  const pauseTimerRef = useRef<number | undefined>(undefined);
  const runTokenRef = useRef(0);

  const voiceAvailable = Boolean(
    offlineVoice(voices, lang) && window.SpeechSynthesisUtterance,
  );

  const revokeBlob = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      streamRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (recordTimerRef.current !== undefined) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = undefined;
    }
    if (recordStopTimeoutRef.current !== undefined) {
      clearTimeout(recordStopTimeoutRef.current);
      recordStopTimeoutRef.current = undefined;
    }
    if (pauseTimerRef.current !== undefined) {
      clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = undefined;
    }
  }, []);

  const stopActive = useCallback(
    (abortRecorder = true) => {
      runTokenRef.current += 1;
      cancelSpeechRef.current?.();
      cancelSpeechRef.current = undefined;
      stopSpeech();
      clearTimers();

      if (audioRef.current) {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        try {
          audioRef.current.pause();
        } catch {}
        audioRef.current = null;
      }

      if (abortRecorder && recorderRef.current) {
        const rec = recorderRef.current;
        rec.ondataavailable = null;
        rec.onstop = null;
        rec.onerror = null;
        try {
          if (rec.state !== "inactive") rec.stop();
        } catch {}
        recorderRef.current = null;
      }
      stopStream();
      setPhase("idle");
      setElapsedMs(0);
    },
    [clearTimers, stopStream],
  );

  const resetAll = useCallback(() => {
    stopActive(true);
    revokeBlob();
    setHasRecording(false);
    setError("");
  }, [stopActive, revokeBlob]);

  // Update rate when global setting changes
  useEffect(() => {
    setRate(settings.rate);
  }, [settings.rate]);

  // Reset recordings & stop media on target change
  useEffect(() => {
    setMicUnsupported(!isRecordingSupported());
    resetAll();
  }, [text, lang, resetAll]);

  // Strictly stop and clean up if Silent Metro Mode turns ON
  useEffect(() => {
    if (settings.silent) {
      stopActive(true);
    }
  }, [settings.silent, stopActive]);

  // Always revoke object URLs and release mic on unmount
  useEffect(() => {
    return () => {
      runTokenRef.current += 1;
      cancelSpeechRef.current?.();
      stopSpeech();
      if (recordTimerRef.current !== undefined)
        clearInterval(recordTimerRef.current);
      if (recordStopTimeoutRef.current !== undefined)
        clearTimeout(recordStopTimeoutRef.current);
      if (pauseTimerRef.current !== undefined)
        clearTimeout(pauseTimerRef.current);
      if (audioRef.current) {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        try {
          audioRef.current.pause();
        } catch {}
        audioRef.current = null;
      }
      if (recorderRef.current) {
        recorderRef.current.ondataavailable = null;
        recorderRef.current.onstop = null;
        recorderRef.current.onerror = null;
        try {
          if (recorderRef.current.state !== "inactive")
            recorderRef.current.stop();
        } catch {}
        recorderRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {}
        });
        streamRef.current = null;
      }
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  if (settings.silent) return null;

  function playModel() {
    onStart?.();
    stopActive(true);
    setError("");
    const token = runTokenRef.current;
    setPhase("model");
    cancelSpeechRef.current = speakOffline(
      text,
      lang,
      settings,
      () => {
        if (runTokenRef.current !== token) return;
        setPhase("idle");
      },
      (msg) => {
        if (runTokenRef.current !== token) return;
        setError(msg);
        setPhase("idle");
      },
      rate,
    );
  }

  function finishRecordingEarly() {
    clearTimers();
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        stopActive(true);
      }
    } else {
      stopActive(true);
    }
  }

  async function startRecording() {
    onStart?.();
    stopActive(true);
    setError("");

    if (!isRecordingSupported()) {
      setMicUnsupported(true);
      setError(
        "Bu tarayıcıda ses kaydı desteklenmiyor; Modeli Dinle ile sesli tekrar edebilirsin.",
      );
      return;
    }

    const token = runTokenRef.current;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      if (runTokenRef.current !== token) return;
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError(
          "Mikrofon izni verilmedi. İstersen tarayıcı ayarlarından açabilir ya da Modeli Dinle ile sesli tekrar edebilirsin.",
        );
      } else {
        setError(
          "Mikrofon başlatılamadı. Modeli Dinle ile sesli tekrar edebilirsin.",
        );
      }
      setPhase("idle");
      return;
    }

    if (runTokenRef.current !== token) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      return;
    }

    streamRef.current = stream;
    const chunks: BlobPart[] = [];
    const mimeType = pickMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
    } catch {
      stopStream();
      setError(
        "Bu tarayıcıda ses kaydı başlatılamadı. Modeli Dinle ile sesli tekrar edebilirsin.",
      );
      setPhase("idle");
      return;
    }

    recorderRef.current = recorder;
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };
    recorder.onerror = () => {
      if (runTokenRef.current !== token) return;
      stopActive(true);
      setError("Kayıt sırasında bir sorun oluştu. Tekrar deneyebilirsin.");
    };
    recorder.onstop = () => {
      clearTimers();
      recorderRef.current = null;
      stopStream();
      if (runTokenRef.current !== token) return;

      const blob = new Blob(chunks, {
        type: recorder.mimeType || mimeType || "audio/webm",
      });
      if (blob.size === 0) {
        setError("Kayıt boş kaldı. Tekrar deneyip biraz daha yüksek konuş.");
        setPhase("idle");
        setElapsedMs(0);
        return;
      }
      revokeBlob();
      blobUrlRef.current = URL.createObjectURL(blob);
      setHasRecording(true);
      setPhase("idle");
      setElapsedMs(0);
      triggerHaptic("correct", haptics);
      playSfx("correct", { enabled: sfx, silent: settings.silent });
    };

    try {
      recorder.start();
    } catch {
      stopActive(true);
      setError(
        "Ses kaydı başlatılamadı. Modeli Dinle ile sesli tekrar edebilirsin.",
      );
      return;
    }

    setPhase("recording");
    setElapsedMs(0);
    const startedAt = Date.now();
    recordTimerRef.current = window.setInterval(() => {
      if (runTokenRef.current !== token) return;
      const nextElapsed = Math.min(MAX_RECORD_MS, Date.now() - startedAt);
      setElapsedMs(nextElapsed);
    }, TICK_MS);
    recordStopTimeoutRef.current = window.setTimeout(() => {
      if (runTokenRef.current !== token) return;
      finishRecordingEarly();
    }, MAX_RECORD_MS);
  }

  function playUserAudio(token: number) {
    const url = blobUrlRef.current;
    if (!url) {
      setPhase("idle");
      return;
    }
    setPhase("compare-user");
    const audio = new Audio(url);
    audioRef.current = audio;
    const done = () => {
      if (runTokenRef.current !== token) return;
      audioRef.current = null;
      setPhase("idle");
    };
    audio.onended = done;
    audio.onerror = () => {
      if (runTokenRef.current !== token) return;
      audioRef.current = null;
      setError("Kayıt oynatılamadı. Tekrar kaydetmeyi deneyebilirsin.");
      setPhase("idle");
    };
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        if (runTokenRef.current !== token) return;
        audioRef.current = null;
        setError("Kayıt oynatılamadı. Tekrar kaydetmeyi deneyebilirsin.");
        setPhase("idle");
      });
    }
  }

  function playSideBySide() {
    if (!hasRecording || !blobUrlRef.current) return;
    onStart?.();
    stopActive(true);
    setError("");
    const token = runTokenRef.current;

    const proceedToUser = () => {
      if (runTokenRef.current !== token) return;
      setPhase("compare-pause");
      pauseTimerRef.current = window.setTimeout(() => {
        if (runTokenRef.current !== token) return;
        playUserAudio(token);
      }, COMPARE_PAUSE_MS);
    };

    if (!voiceAvailable) {
      setError(
        "Cihaz sesi bulunamadı; sadece senin kaydın oynatılıyor.",
      );
      playUserAudio(token);
      return;
    }

    setPhase("compare-model");
    cancelSpeechRef.current = speakOffline(
      text,
      lang,
      settings,
      proceedToUser,
      () => {
        if (runTokenRef.current !== token) return;
        setError("Model sesi çalınamadı; senin kaydın oynatılıyor.");
        playUserAudio(token);
      },
      rate,
    );
  }

  const remainingSec = Math.max(0, (MAX_RECORD_MS - elapsedMs) / 1000).toFixed(
    1,
  );
  const progressRatio = Math.min(1, elapsedMs / MAX_RECORD_MS);
  const ringOffset = RING_CIRCUMFERENCE * (1 - progressRatio);
  const isBusy = phase !== "idle";

  const statusText: Record<MirrorPhase, string> = {
    idle: hasRecording
      ? "Kayıt hazır! Yan Yana Dinle ile telaffuzunu kıyasla."
      : "Sesin yalnızca bu cihazın belleğinde kalır, hiç yüklenmez.",
    model: `Model ses çalınıyor (${rate === 1 ? "1.0×" : "0.75×"})…`,
    recording: `Konuşabilirsin… ${remainingSec} sn kaldı`,
    "compare-model": "1/2 · Model ses çalınıyor…",
    "compare-pause": "Şimdi senin sesin…",
    "compare-user": "2/2 · Senin sesin çalınıyor…",
  };

  if (collapsible && !open) {
    return (
      <div className="voice-mirror-wrap" data-testid="voice-mirror">
        <button
          type="button"
          className="audio-button voice-mirror-toggle"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
        >
          <Mic size={16} aria-hidden />
          {toggleLabel}
        </button>
      </div>
    );
  }

  return (
    <div
      className="voice-mirror-wrap"
      data-testid="voice-mirror"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="voice-mirror-panel" data-phase={phase}>
        <div className="row voice-mirror-head">
          <strong className="voice-mirror-title">
            <Mic size={15} aria-hidden /> Kaydet &amp; Yan Yana Dinle
          </strong>
          <div className="voice-mirror-head-actions">
            <button
              type="button"
              className="voice-mirror-rate"
              aria-label={`Model hızı: ${rate === 1 ? "1.0×" : "0.75×"}`}
              aria-pressed={rate === 0.75}
              onClick={() => setRate((r) => (r === 1 ? 0.75 : 1))}
            >
              {rate === 1 ? "1.0×" : "0.75×"}
            </button>
            {collapsible && (
              <button
                type="button"
                className="voice-mirror-close"
                aria-label="Ses aynasını kapat"
                onClick={() => {
                  stopActive(true);
                  setOpen(false);
                }}
              >
                <X size={15} aria-hidden />
              </button>
            )}
          </div>
        </div>

        <div className="voice-mirror-actions">
          <button
            type="button"
            className="audio-button voice-mirror-btn"
            disabled={phase === "recording"}
            onClick={playModel}
          >
            <Volume2 size={16} aria-hidden />
            <span>Modeli Dinle</span>
          </button>

          {phase === "recording" ? (
            <button
              type="button"
              className="audio-button voice-mirror-btn voice-mirror-recording-btn"
              data-recording="true"
              onClick={finishRecordingEarly}
            >
              <svg
                className="voice-mirror-ring"
                width="26"
                height="26"
                viewBox="0 0 48 48"
                aria-hidden="true"
              >
                <circle
                  className="voice-mirror-ring-track"
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth="5"
                />
                <circle
                  className="voice-mirror-ring-fill"
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth="5"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <span>Durdur ({remainingSec} sn)</span>
            </button>
          ) : (
            <button
              type="button"
              className="audio-button voice-mirror-btn"
              onClick={() => void startRecording()}
            >
              <Mic size={16} aria-hidden />
              <span>{hasRecording ? "Yeniden Kaydet" : "Konuş (3 sn)"}</span>
            </button>
          )}

          {phase === "compare-model" ||
          phase === "compare-pause" ||
          phase === "compare-user" ? (
            <button
              type="button"
              className="audio-button voice-mirror-btn"
              onClick={() => stopActive(true)}
            >
              <Square size={15} aria-hidden />
              <span>Durdur</span>
            </button>
          ) : (
            <button
              type="button"
              className="audio-button voice-mirror-btn voice-mirror-compare-btn"
              disabled={!hasRecording || isBusy}
              onClick={playSideBySide}
            >
              <Play size={16} aria-hidden />
              <span>Yan Yana Dinle</span>
            </button>
          )}
        </div>

        <small className="voice-mirror-status" role="status" aria-live="polite">
          {statusText[phase]}
        </small>

        {micUnsupported && !error && (
          <small className="voice-mirror-error" role="status">
            Bu tarayıcıda ses kaydı desteklenmiyor; Modeli Dinle ile sesli
            tekrar edebilirsin.
          </small>
        )}

        {error && (
          <small className="voice-mirror-error" role="status">
            {error}
          </small>
        )}
      </div>
    </div>
  );
}
