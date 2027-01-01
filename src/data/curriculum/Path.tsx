import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  BookText,
  Check,
  ChevronDown,
  GraduationCap,
  Headphones,
  Lock,
  MessagesSquare,
  Sparkles,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import type { State } from "../../db/storage";
import { triggerHaptic } from "../../engine/haptics";
import type { Destination, NodeKind, Run } from "../../engine/session";
import {
  levelDescriptions,
  levelIndex,
  levels,
  nextLevelFor,
  type BuiltUnit,
} from "./builder";

// Winding left-center-right rhythm for circular stepping stones (safe on 360px screens)
const WINDING_OFFSETS = [0, -1, -1.4, -0.9, 0, 1, 1.4, 0.9];

function NodeIcon({
  status,
  kind,
}: {
  status: "completed" | "active" | "locked" | "unlocked";
  kind?: NodeKind;
}) {
  if (status === "completed") return <Check size={30} strokeWidth={3} />;
  if (status === "locked") return <Lock size={23} strokeWidth={2.3} />;
  const size = status === "active" ? 30 : 25;
  switch (kind) {
    case "kana":
      return <Sparkles size={size} />;
    case "grammar":
      return <GraduationCap size={size} />;
    case "reflex":
      return <Zap size={size} />;
    case "story":
      return <BookText size={size} />;
    case "listen":
      return <Headphones size={size} />;
    case "roleplay":
      return <MessagesSquare size={size} />;
    case "exam":
      return <Trophy size={size} />;
    default:
      return <BookOpen size={size} />;
  }
}

type Props = {
  state: State;
  activeLevel: string;
  onSelectLevel: (level: string) => void;
  path: BuiltUnit[];
  loadingContent: boolean;
  error: boolean;
  pending?: Run;
  open: (d: Destination) => void;
  resume: () => void;
};

export function Path({
  state,
  activeLevel,
  onSelectLevel,
  path,
  loadingContent,
  error,
  pending,
  open,
  resume,
}: Props) {
  const { lang, completed } = state;
  const options = levels[lang];
  const placementLevel = state.placement[lang] ?? options[0];
  const highestUnlocked = state.unlockedLevel[lang] ?? placementLevel;
  const placementIdx = levelIndex(lang, placementLevel);
  const unlockedIdx = Math.max(placementIdx, levelIndex(lang, highestUnlocked));
  const currentLevelIdx = levelIndex(lang, activeLevel);

  const allSteps = path.flatMap((u) => u.steps);
  const completedInLevel = allSteps.filter((s) => completed[s.step!]).length;
  const firstIncompleteIdx = allSteps.findIndex((s) => !completed[s.step!]);
  const activeStep =
    firstIncompleteIdx >= 0 ? allSteps[firstIncompleteIdx]?.step : undefined;
  const allCompleted = allSteps.length > 0 && firstIncompleteIdx === -1;
  const nextLevel = nextLevelFor(lang, activeLevel);

  // Is this level strictly prior to the user's chosen starting placement?
  const isPriorUnlockedLevel = currentLevelIdx < placementIdx;
  const isFutureLockedLevel = currentLevelIdx > unlockedIdx;

  const [shakenStep, setShakenStep] = useState<string | null>(null);
  const [lockToast, setLockToast] = useState("");
  const [levelSheetOpen, setLevelSheetOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const shakeTimerRef = useRef<number | undefined>(undefined);
  const toastTimerRef = useRef<number | undefined>(undefined);
  const lastScrolledRef = useRef<string>("");

  useEffect(() => {
    const sheet = dialogRef.current;
    if (!sheet) return;
    if (levelSheetOpen && !sheet.open) sheet.showModal();
    else if (!levelSheetOpen && sheet.open) sheet.close();
  }, [levelSheetOpen]);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Auto-scroll the ONE active current node into view when opening Yol or unlocking a new step
  useEffect(() => {
    if (!path.length || loadingContent) return;
    const targetId = activeStep ?? allSteps[0]?.step;
    if (!targetId) return;
    const scrollKey = `${lang}:${activeLevel}:${targetId}`;
    if (lastScrolledRef.current === scrollKey) return;
    lastScrolledRef.current = scrollKey;

    const frame = requestAnimationFrame(() => {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      // Keep the top header and [A1 ▾] / [N5 ▾] level pill visible on the first 2 steps
      if (firstIncompleteIdx <= 1 || !activeStep) {
        window.scrollTo({ top: 0, behavior: "auto" });
        return;
      }
      const el = document.getElementById("node-" + targetId);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const targetY = Math.max(0, window.scrollY + rect.top - 124);
      window.scrollTo({
        top: targetY,
        behavior: reduced ? "auto" : "smooth",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [lang, activeLevel, activeStep, firstIncompleteIdx, path.length, loadingContent, allSteps]);

  function handleLockedTap(stepId: string) {
    triggerHaptic("incorrect", state.haptics);
    setShakenStep(null);
    requestAnimationFrame(() => setShakenStep(stepId));
    setLockToast("Önce önceki adımı tamamla");
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => setShakenStep(null), 460);
    toastTimerRef.current = window.setTimeout(() => setLockToast(""), 2800);
  }

  let globalIndex = 0;

  return (
    <section className="linear-path" aria-label={`${activeLevel} öğrenme yolu`}>
      <header className="panel path-level-banner">
        <div className="row path-level-top">
          <div className="path-level-info">
            <span className="path-lang-kicker">
              {lang === "jp" ? "Japonca Yolu" : "İngilizce Yolu"}
            </span>
            <h1>{activeLevel}</h1>
            <small>{levelDescriptions[activeLevel] ?? activeLevel}</small>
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
        {allSteps.length > 0 && (
          <div className="path-level-progress">
            <div className="row">
              <small>Seviye ilerlemesi</small>
              <small>
                <b>{completedInLevel}</b> / {allSteps.length} adım
              </small>
            </div>
            <progress max={allSteps.length} value={completedInLevel} />
          </div>
        )}
      </header>

      {error ? (
        <p className="panel practice-notice">
          {activeLevel} yol haritası yüklenemedi.
        </p>
      ) : loadingContent ? (
        <p role="status" className="panel practice-notice">
          {activeLevel} yol haritası hazırlanıyor…
        </p>
      ) : (
        <div className="winding-units">
          {path.map((unit, unitIndex) => {
            const unitDone = unit.steps.filter(
              (s) => completed[s.step!],
            ).length;
            const unitComplete =
              unit.steps.length > 0 && unitDone === unit.steps.length;

            return (
              <section
                key={unit.title + unitIndex}
                id={"unit-" + unitIndex}
                className="winding-unit"
                aria-label={`Ünite ${unitIndex + 1}: ${unit.title}`}
              >
                <div
                  className="path-unit-banner panel"
                  data-tone={unitIndex % 4}
                  data-complete={unitComplete ? "true" : undefined}
                >
                  <div className="row">
                    <span className="unit-kicker">
                      {activeLevel} · ÜNİTE {unitIndex + 1}
                    </span>
                    <span className="unit-count">
                      {unitDone} / {unit.steps.length}
                    </span>
                  </div>
                  <h2>{unit.title}</h2>
                  {unit.subtitle && <small>{unit.subtitle}</small>}
                </div>

                <ol className="stepping-trail">
                  {unit.steps.map((step, localIdx) => {
                    const idx = globalIndex++;
                    const stepId = step.step!;
                    const isDone = Boolean(completed[stepId]);
                    let status: "completed" | "active" | "locked" | "unlocked";
                    if (isFutureLockedLevel) {
                      status = "locked";
                    } else if (isPriorUnlockedLevel) {
                      status = isDone ? "completed" : "unlocked";
                    } else if (isDone) {
                      status = "completed";
                    } else if (idx === firstIncompleteIdx) {
                      status = "active";
                    } else {
                      status = "locked";
                    }

                    const offsetFactor =
                      WINDING_OFFSETS[localIdx % WINDING_OFFSETS.length];
                    const isResumable =
                      status === "active" && pending?.step === stepId;
                    const labelText = step.shortLabel ?? step.title;
                    const statusSr =
                      status === "completed"
                        ? "Tamamlandı, tekrar oynat"
                        : status === "active"
                          ? "Sıradaki adım, başla"
                          : status === "locked"
                            ? "Kilitli"
                            : "Açık adım";

                    return (
                      <li
                        key={stepId}
                        className="stepping-slot"
                        style={
                          {
                            "--offset": offsetFactor,
                          } as React.CSSProperties
                        }
                      >
                        <div className="node-anchor">
                          {status === "active" && (
                            <span className="start-callout" aria-hidden="true">
                              {isResumable ? "DEVAM ET" : "BAŞLA"}
                            </span>
                          )}
                          <button
                            type="button"
                            id={"node-" + stepId}
                            className="path-node"
                            data-node-status={status}
                            data-node-kind={step.nodeKind ?? "vocab"}
                            data-shake={
                              shakenStep === stepId ? "true" : undefined
                            }
                            aria-current={
                              status === "active" ? "step" : undefined
                            }
                            aria-label={`${step.title} (${statusSr})`}
                            onClick={() => {
                              if (status === "locked") {
                                handleLockedTap(stepId);
                                return;
                              }
                              if (pending?.step === stepId) {
                                resume();
                              } else {
                                open(step);
                              }
                            }}
                          >
                            <span className="path-node-disc" aria-hidden="true">
                              <NodeIcon status={status} kind={step.nodeKind} />
                            </span>
                            <span className="path-node-label">{labelText}</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}

          {allCompleted && nextLevel && (
            <div className="panel level-complete-banner">
              <strong>{activeLevel} tamamlandı!</strong>
              <p>
                Tebrikler! Bir sonraki seviye olan <b>{nextLevel}</b> kilidi
                açıldı.
              </p>
              <button
                className="primary"
                onClick={() => onSelectLevel(nextLevel)}
              >
                {nextLevel} Seviyesine Geç <ArrowRight size={18} />
              </button>
            </div>
          )}
        </div>
      )}

      {lockToast && (
        <div role="status" aria-live="polite" className="lock-toast">
          <Lock size={16} aria-hidden />
          <span>{lockToast}</span>
        </div>
      )}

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
          <h2 id="level-sheet-heading">Seviyeler</h2>
          <p className="level-sheet-note">
            Kilidi açılmış seviyelere geçebilirsin. Başlangıç seviyeni
            değiştirmek için <b>Profil</b> sekmesini kullan.
          </p>
          <div className="level-sheet-list" role="group" aria-label="Seviye">
            {options.map((lvl, i) => {
              const locked = i > unlockedIdx;
              return (
                <button
                  key={lvl}
                  type="button"
                  className="audio-button level-option"
                  aria-pressed={lvl === activeLevel}
                  aria-disabled={locked ? "true" : undefined}
                  disabled={locked}
                  onClick={() => {
                    if (locked) return;
                    onSelectLevel(lvl);
                    setLevelSheetOpen(false);
                  }}
                >
                  <strong>{lvl}</strong>
                  <small>{levelDescriptions[lvl] ?? lvl}</small>
                  {locked ? (
                    <Lock size={16} aria-hidden />
                  ) : lvl === activeLevel ? (
                    <Check size={18} aria-hidden />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </dialog>
    </section>
  );
}
