export type SfxKind = "correct" | "incorrect";

export type SfxOptions = {
  enabled: boolean;
  silent: boolean;
};

type AudioContextConstructor = typeof AudioContext;

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedCtx && sharedCtx.state !== "closed") return sharedCtx;
  const w = window as Window & {
    webkitAudioContext?: AudioContextConstructor;
  };
  const Ctor = window.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return null;
  sharedCtx = new Ctor();
  return sharedCtx;
}

export function playSfx(kind: SfxKind, options: SfxOptions): boolean {
  // Strictly muted whenever Silent Metro Mode is ON or the user disabled SFX.
  if (options.silent || !options.enabled) return false;
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);

    if (kind === "correct") {
      // Soft ascending two-note sine chime (C5 -> E5, ~160ms total).
      const notes: [number, number, number][] = [
        [523.25, 0, 0.085],
        [659.25, 0.065, 0.16],
      ];
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.09, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.165);
      for (const [freq, startOffset, endOffset] of notes) {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + startOffset);
        osc.connect(gain);
        osc.start(now + startOffset);
        osc.stop(now + endOffset);
      }
      return true;
    }

    // Gentle low muted thud (triangle sweep 190 Hz -> 115 Hz, ~130ms).
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.13);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.135);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.14);
    return true;
  } catch {
    return false;
  }
}
