import { Canvas3D } from "../../components/Canvas3D";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Route,
  Target,
  VolumeX,
  X,
} from "lucide-react";
import type { State } from "../../db/storage";
import type { DailyPlaylist, Tempo } from "../../engine/playlist";
import type { Destination, Run } from "../../engine/session";
import {
  levelDescriptions,
  levels,
  type BuiltUnit,
} from "./builder";

const tempos: { value: Tempo; label: string }[] = [
  { value: 3, label: "3 dk" },
  { value: 6, label: "6 dk" },
  { value: 12, label: "12 dk" },
];

type Props = {
  state: State;
  activeLevel: string;
  onSelectLevel: (level: string) => void;
  path: BuiltUnit[];
  loadingContent: boolean;
  error: boolean;
  playlist?: DailyPlaylist;
  tempo: Tempo;
  onSelectTempo: (tempo: Tempo) => void;
  onStartPlaylist: () => void;
  pending?: Run;
  open: (d: Destination) => void;
  resume: () => void;
  todayActivity: number;
  learnedCount: number;
  dueCount: number;
  onOpenDue: () => void;
};

export function Path({
  state,
  activeLevel,
  onSelectLevel,
  path,
  loadingContent,
  error,
  playlist,
  tempo,
  onSelectTempo,
  onStartPlaylist,
  pending,
  open,
  resume,
  todayActivity,
  learnedCount,
  dueCount,
  onOpenDue,
}: Props) {
  const { lang, completed } = state;
  const options = levels[lang];
  const all = path.flatMap((u) => u.steps);
  const next = all.find((d) => !completed[d.step!]);
  const activeStep = pending?.step ?? next?.step;
  const current = path.findIndex((u) =>
    u.steps.some((s) => s.step === activeStep),
  );
  const allCompleted = all.length > 0 && !next;
  const nextLevel = options[options.indexOf(activeLevel) + 1];

  useEffect(() => {
    const station = window.history.state?.station;
    if (!station || !path.length) return;
    const button = document.getElementById("station-" + station);
    if (button) {
      const frame = requestAnimationFrame(() => {
        const target = button.offsetHeight ? button : button.closest(".unit");
        target?.scrollIntoView({ block: "center" });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [activeLevel, path.length]);

  const [expanded, expand] = useState<Record<number, boolean>>({});
  const [levelSheetOpen, setLevelSheetOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    expand({});
  }, [activeLevel, lang]);

  useEffect(() => {
    const sheet = dialogRef.current;
    if (!sheet) return;
    if (levelSheetOpen && !sheet.open) sheet.showModal();
    else if (!levelSheetOpen && sheet.open) sheet.close();
  }, [levelSheetOpen]);

  function jump() {
    if (current < 0) return;
    expand((prev) => ({ ...prev, [current]: true }));
    requestAnimationFrame(() =>
      document
        .getElementById("unit-" + current)
        ?.scrollIntoView({ block: "start" }),
    );
  }

  const canResume = Boolean(
    pending && (!pending.playlist || pending.playlist.tempo === tempo),
  );

  return (
    <>
      {playlist && (
        <section className="hero daily-hero" aria-labelledby="daily-session-heading">
          <Canvas3D />
          <div className="heroText">
            <span className="tag">
              <Route size={15} /> {activeLevel} · {playlist.unitTitle}
            </span>
            <h1 id="daily-session-heading">Bugünkü Metro Seansın</h1>
            <ol className="playlist-preview">
              {playlist.summaries.map((stage, idx) => (
                <li key={stage.kind + idx}>
                  <b>{idx + 1}.</b>
                  <span>
                    <strong>{stage.label}</strong> · {stage.detail}
                    {stage.adaptedSilent && (
                      <em className="silent-badge">
                        <VolumeX size={13} aria-hidden /> Sessiz Mod
                      </em>
                    )}
                  </span>
                </li>
              ))}
            </ol>
            <div
              className="tempo-selector"
              role="group"
              aria-label="Seans süresi"
            >
              {tempos.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={tempo === value}
                  onClick={() => onSelectTempo(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              className="hero-cta"
              onClick={() => (canResume ? resume() : onStartPlaylist())}
            >
              {canResume
                ? "Seansa Devam Et"
                : `Seansa Başla (${tempo} dk)`}{" "}
              <ArrowRight size={18} />
            </button>
          </div>
        </section>
      )}

      <section className="stats panel" aria-label="Günlük hedef özeti">
        <div className="goal">
          <div className="row">
            <strong>
              <Target /> Günlük hedef
            </strong>
            <span>
              <b>{todayActivity}</b> / 10 etkinlik
            </span>
          </div>
          <small>
            Kart, dil bilgisi, okuma, dinleme ve çizim çalışmaları hedefe
            eklenir.
          </small>
          <progress max="10" value={Math.min(todayActivity, 10)} />
        </div>
        <div className="numbers">
          <div className="stat-item">
            <i>
              <CheckCircle2 />
            </i>
            <div>
              <b>{learnedCount}</b>
              <small>Çalışılan</small>
            </div>
          </div>
          <button
            type="button"
            className="stat-item stat-clickable"
            onClick={onOpenDue}
          >
            <i>
              <RotateCcw />
            </i>
            <div>
              <b>{dueCount}</b>
              <small>Tekrar bekleyen</small>
            </div>
            <ChevronRight className="stat-chevron" size={17} aria-hidden />
          </button>
        </div>
      </section>

      <div className="route-map">
        <div className="unit-list-head row">
          <div className="unit-list-title">
            <h2>{activeLevel} Yol Haritası</h2>
            {current >= 0 && (
              <button type="button" className="jump-pill" onClick={jump}>
                Aktif Üniteye Git
              </button>
            )}
          </div>
          <button
            type="button"
            className="audio-button level-pill"
            aria-label={`Seviye: ${activeLevel}`}
            aria-haspopup="dialog"
            aria-expanded={levelSheetOpen}
            onClick={() => setLevelSheetOpen(true)}
          >
            <span>{activeLevel}</span>
            <ChevronDown size={16} aria-hidden />
          </button>
        </div>

        {allCompleted && nextLevel && (
          <div className="panel level-complete-banner">
            <strong>{activeLevel} tamamlandı!</strong>
            <button
              className="primary"
              onClick={() => onSelectLevel(nextLevel)}
            >
              {nextLevel} Seviyesine Geç <ArrowRight size={18} />
            </button>
          </div>
        )}

        {error ? (
          <p>{activeLevel} yol haritası yüklenemedi.</p>
        ) : loadingContent ? (
          <p role="status">{activeLevel} içeriği yükleniyor…</p>
        ) : (
          path.map(({ title, steps }, i) => {
            const shown = expanded[i] ?? i === current;
            const total = steps.filter((s) => completed[s.step!]).length;
            return (
              <section
                key={title}
                id={"unit-" + i}
                className="panel unit"
                data-mark={
                  total && total === steps.length ? "correct" : undefined
                }
              >
                <div className="row">
                  <small>
                    {activeLevel} · Ünite {i + 1}
                  </small>
                  <small>
                    {total}/{steps.length} adım
                  </small>
                </div>
                <h2>
                  <button
                    className="unit-toggle"
                    aria-expanded={shown}
                    onClick={() => expand((prev) => ({ ...prev, [i]: !shown }))}
                  >
                    {title}
                    <ChevronRight aria-hidden size={20} />
                  </button>
                </h2>
                {steps.length > 0 && (
                  <progress value={total} max={steps.length} />
                )}
                <div hidden={!shown}>
                  {steps.map((s) => (
                    <button
                      className="station"
                      id={"station-" + s.step}
                      key={s.step}
                      aria-current={s.step === activeStep ? "step" : undefined}
                      onClick={() =>
                        pending?.step === s.step ? resume() : open(s)
                      }
                    >
                      <span>
                        {completed[s.step!] ? <Check size={16} /> : null}
                      </span>
                      {s.title}
                      <ChevronRight size={16} />
                    </button>
                  ))}
                </div>
              </section>
            );
          })
        )}
      </div>

      <dialog
        ref={dialogRef}
        className="word-sheet level-sheet"
        aria-labelledby="level-sheet-heading"
        onClose={() => setLevelSheetOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setLevelSheetOpen(false);
        }}
      >
        <div className="word-sheet-content">
          <button
            type="button"
            className="square"
            aria-label="Seviye seçimini kapat"
            onClick={() => setLevelSheetOpen(false)}
          >
            <X />
          </button>
          <h2 id="level-sheet-heading">Seviye Seç</h2>
          <div className="level-sheet-list" role="group" aria-label="Seviye">
            {options.map((l) => (
              <button
                key={l}
                type="button"
                className="audio-button level-option"
                aria-pressed={l === activeLevel}
                onClick={() => {
                  onSelectLevel(l);
                  setLevelSheetOpen(false);
                }}
              >
                <strong>{l}</strong>
                <small>{levelDescriptions[l] ?? l}</small>
                {l === activeLevel && <Check size={18} aria-hidden />}
              </button>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}
