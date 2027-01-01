import { Canvas3D } from "../../components/Canvas3D";
import { useFilter } from "../../components/Filter";
import { useDraft, type Run } from "../../engine/session";
import type { Change } from "../../db/storage";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from "lucide-react";
import {
  isJapaneseLevel,
  japaneseLevels,
  type JapaneseLevel,
  type WritingGroup,
  type WritingLibrary,
} from "../../data";
import type { State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { playSfx } from "../../engine/sfx";
import { Options } from "../flashcards/Session";

type Point = { x: number; y: number };
type Stroke = Point[];

function DrawingCanvas({
  character,
  guide,
  strokes,
  update,
  locked,
  feedback,
}: {
  character: string;
  guide: boolean;
  strokes: Stroke[];
  update: (strokes: Stroke[]) => void;
  locked: boolean;
  feedback?: "correct" | "retry";
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<{ id: number; stroke: Stroke } | null>(null);
  const committed = useRef(strokes);
  const frame = useRef(0);

  function paint() {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const { width, height } = element;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = getComputedStyle(element).color;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = width / 55;
    ctx.lineCap = ctx.lineJoin = "round";
    const paths = pointer.current
      ? [...committed.current, pointer.current.stroke]
      : committed.current;
    for (const points of paths) {
      const first = points[0];
      ctx.beginPath();
      if (points.length === 1) {
        ctx.arc(
          first.x * width,
          first.y * height,
          ctx.lineWidth / 2,
          0,
          2 * Math.PI,
        );
        ctx.fill();
        continue;
      }
      ctx.moveTo(first.x * width, first.y * height);
      for (let i = 1; i < points.length - 1; i++) {
        const a = points[i],
          b = points[i + 1];
        ctx.quadraticCurveTo(
          a.x * width,
          a.y * height,
          ((a.x + b.x) * width) / 2,
          ((a.y + b.y) * height) / 2,
        );
      }
      const last = points.at(-1)!;
      ctx.lineTo(last.x * width, last.y * height);
      ctx.stroke();
    }
  }

  useEffect(() => {
    committed.current = strokes;
    paint();
  }, [strokes]);
  useEffect(() => {
    const element = canvas.current!;
    const observer = new ResizeObserver(() => {
      const bounds = element.getBoundingClientRect();
      const scale = window.devicePixelRatio || 1;
      element.width = Math.max(1, Math.round(bounds.width * scale));
      element.height = Math.max(1, Math.round(bounds.height * scale));
      paint();
    });
    observer.observe(element);
    const theme = new MutationObserver(paint);
    theme.observe(element.closest(".app")!, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      observer.disconnect();
      theme.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, []);

  function sample(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const native = event.nativeEvent;
    const samples = native.getCoalescedEvents?.();
    return (samples?.length ? samples : [native]).map(
      ({ clientX, clientY }) => ({
        x: (clientX - bounds.left) / bounds.width,
        y: (clientY - bounds.top) / bounds.height,
      }),
    );
  }

  function redraw() {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(paint);
  }

  function finish(event: PointerEvent<HTMLCanvasElement>, save: boolean) {
    if (pointer.current?.id !== event.pointerId) return;
    const { stroke } = pointer.current;
    pointer.current = null;
    if (save) {
      const [end] = sample(event);
      const last = stroke.at(-1)!;
      if (end.x !== last.x || end.y !== last.y) stroke.push(end);
      committed.current = [...committed.current, stroke];
      update(committed.current);
    }
    redraw();
  }

  return (
    <div className="drawing-grid" data-feedback={feedback}>
      {guide && (
        <span className="drawing-guide" lang="ja" aria-hidden>
          {character}
        </span>
      )}
      <canvas
        ref={canvas}
        aria-label="Japonca çizim alanı"
        onPointerDown={(event) => {
          if (locked || pointer.current || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pointer.current = { id: event.pointerId, stroke: sample(event) };
          redraw();
        }}
        onPointerMove={(event) => {
          if (pointer.current?.id !== event.pointerId) return;
          for (const point of sample(event)) pointer.current.stroke.push(point);
          redraw();
        }}
        onPointerUp={(event) => finish(event, true)}
        onPointerCancel={(event) => finish(event, false)}
        onLostPointerCapture={(event) => finish(event, false)}
      />
    </div>
  );
}

const groups: Record<WritingGroup, string> = {
  hiragana: "Hiragana",
  katakana: "Katakana",
  kanji: "Kanji",
};

export function DrawingBoard({
  library,
  state,
  change,
  run,
  navigate,
  onAdvance,
  nextTitle,
}: {
  library: WritingLibrary;
  state: State;
  change: Change;
  run?: Run;
  navigate: (path: string) => void;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const guidedChar = Boolean(run?.character);
  const guidedLevel = isJapaneseLevel(run?.mode) ? run.mode : undefined;
  const [level, setLevel] = useDraft<JapaneseLevel>(
    "kanjiLevel",
    guidedLevel ?? "N5",
  );
  const [group, setGroup] = useDraft<WritingGroup>("group", () =>
    guidedLevel
      ? "kanji"
      : library.hiragana.length
        ? "hiragana"
        : library.katakana.length
          ? "katakana"
          : "kanji",
  );
  const kanji = library.kanji.filter((entry) => entry.level === level);
  const entries = group === "kanji" ? kanji : library[group];
  const search = useFilter("Kanji ara");
  const matches = library.kanji.filter((e) =>
    search.matches(
      e.character,
      e.meaning,
      e.on,
      e.kun,
      e.example.romaji,
      e.example.reading,
    ),
  );
  const [recent, remember] = useDraft<string[]>("recent", []);
  const initial = entries.findIndex(
    ({ character }) => character === run?.character,
  );
  const [index, setIndex] = useDraft("index", Math.max(0, initial));
  const [strokes, update] = useDraft<Stroke[]>("strokes", []);
  const [guidedDone, setGuidedDone] = useDraft("guidedDone", false);
  // Default compact to true in free drawing for a clutter-free mobile canvas.
  const [compact, compactMode] = useState(true);
  const [guide, setGuide] = useState(true);
  const [message, setMessage] = useState("");
  const [outcome, setOutcome] = useState<"correct" | "retry">();
  const [saving, setSaving] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [attempt, resetCanvas] = useState(0);

  if (!entries[index])
    return (
      <>
        <p>Bu çizim paketi eksik.</p>
        {(Object.keys(groups) as WritingGroup[])
          .filter((g) => library[g].length)
          .map((g) => (
            <button
              key={g}
              className="audio-button"
              onClick={() => {
                setGroup(g);
                select(0);
              }}
            >
              {groups[g]}
            </button>
          ))}
      </>
    );
  const {
    character,
    meaning,
    romaji,
    on,
    kun,
    strokes: count,
    example,
  } = entries[index];
  const result = state.writing[character];

  function select(next: number) {
    search.clear();
    setIndex(next);
    update([]);
    resetCanvas((value) => value + 1);
    setMessage("");
    setOutcome(undefined);
    setCelebrate(false);
  }

  async function assess(mastered: boolean) {
    if (saving || !strokes.length) return;
    triggerHaptic(mastered ? "correct" : "incorrect", state.haptics);
    playSfx(mastered ? "correct" : "incorrect", {
      enabled: state.sfx,
      silent: state.audio.silent,
    });
    setSaving(true);
    const saved = await change(
      (current) => ({
        ...current,
        activity: recordActivity(current.activity, "jp"),
        writing: {
          ...current.writing,
          [character]: {
            attempts: (current.writing[character]?.attempts ?? 0) + 1,
            mastered,
          },
        },
      }),
      mastered && (!run?.character || character === run.character),
    );
    if (saved) {
      remember(
        [character, ...recent.filter((c) => c !== character)].slice(0, 5),
      );
      if (guidedChar && mastered) {
        update([]);
        resetCanvas((value) => value + 1);
        setGuidedDone(true);
        setCelebrate(true);
        setOutcome("correct");
        setMessage(character + " tamam!");
      } else {
        select(mastered ? (index + 1) % entries.length : index);
        setCelebrate(mastered);
        setOutcome(mastered ? "correct" : "retry");
        setMessage(
          mastered
            ? character +
                " tamam. Sırada " +
                entries[(index + 1) % entries.length].character +
                " var."
            : character + " için bir kez daha deneyelim.",
        );
      }
    }
    setSaving(false);
  }

  return (
    <section
      className="practice-panel panel drawing"
      data-compact={guidedChar ? "guided" : compact}
      data-feedback={outcome}
    >
      {guidedChar ? (
        <div className="row guided-drawing-head">
          <button
            type="button"
            className="audio-button"
            onClick={() => navigate("/")}
          >
            <ArrowLeft size={16} /> Yola dön
          </button>
          <strong>
            {guidedLevel ? `${guidedLevel} · ` : ""}Çizim · {character}
          </strong>
        </div>
      ) : (
        <>
          <div className="group-picker">
            <button
              aria-label={compact ? undefined : "Seçicileri gizle"}
              className="audio-button compact-toggle"
              aria-expanded={!compact}
              onClick={() => compactMode(!compact)}
            >
              {compact ? (
                groups[group] +
                (group === "kanji" ? " · " + level : "") +
                " · Değiştir"
              ) : (
                <ChevronUp size={18} />
              )}
            </button>
            <h2>Japonca Çizim Tahtası</h2>
            <div
              className="practice-actions"
              aria-label="Karakter türü"
              role="group"
            >
              {(Object.keys(groups) as WritingGroup[]).map((key) => (
                <button
                  className="audio-button"
                  key={key}
                  disabled={saving || !library[key].length}
                  aria-pressed={group === key}
                  onClick={() => {
                    if (key !== group) {
                      setGroup(key);
                      select(0);
                    }
                  }}
                >
                  {groups[key]}
                </button>
              ))}
            </div>
          </div>
          {group === "kanji" && (
            <div
              className="practice-actions"
              aria-label="Kanji seviyesi"
              role="group"
            >
              {japaneseLevels.map((option) => (
                <button
                  className="audio-button"
                  key={option}
                  aria-pressed={level === option}
                  disabled={
                    saving ||
                    !library.kanji.some((entry) => entry.level === option)
                  }
                  onClick={() => {
                    if (level !== option) {
                      setLevel(option);
                      select(0);
                    }
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          <div className="drawing-picker">
            {group === "kanji" && !compact && search.bar}
            {group === "kanji" && !compact && search.active && (
              <div className="kanji-results panel">
                {matches.length === 0 && <p>Kanji bulunamadı.</p>}
                {matches.map((e) => (
                  <button
                    className="audio-button"
                    disabled={saving}
                    key={e.character}
                    onClick={() => {
                      if (e.level) setLevel(e.level);
                      select(
                        library.kanji
                          .filter((k) => k.level === e.level)
                          .indexOf(e),
                      );
                    }}
                  >
                    {e.character} · {e.level} · {e.meaning}
                  </button>
                ))}
              </div>
            )}
            <button
              className="square"
              aria-label="Önceki karakter"
              disabled={saving}
              onClick={() =>
                select((index - 1 + entries.length) % entries.length)
              }
            >
              <ChevronLeft />
            </button>
            <select
              aria-label="Çizilecek karakter"
              value={index}
              disabled={saving}
              onChange={(event) => select(Number(event.target.value))}
            >
              {entries.map((entry, i) => (
                <option value={i} key={entry.character}>
                  {entry.character} · {i + 1}/{entries.length}
                </option>
              ))}
            </select>
            <button
              className="square"
              aria-label="Sonraki karakter"
              disabled={saving}
              onClick={() => select((index + 1) % entries.length)}
            >
              <ChevronRight />
            </button>
          </div>
        </>
      )}

      <div key={character + message + attempt} className="drawing-meta">
        <p
          role="status"
          className={message && outcome ? "feedback-banner" : undefined}
          data-mark={message ? outcome : undefined}
        >
          {message && (
            <span className="feedback-banner-head">
              {outcome && (
                <span className="feedback-icon" aria-hidden="true">
                  {outcome === "correct" ? "✓" : "↺"}
                </span>
              )}
              <span>{message}</span>
            </span>
          )}
        </p>
        <strong lang="ja">{character}</strong>
        {state.romaji && romaji && <span lang="ja-Latn">{romaji}</span>}
        {meaning && (
          <span>
            {meaning} · {count} çizgi
          </span>
        )}
        {on && (
          <small>
            On <span lang="ja">{on}</span> · Kun <span lang="ja">{kun}</span>
          </small>
        )}
        <small>
          <span lang="ja">
            {state.furigana && (example.reading || example.furigana) ? (
              <ruby>
                {example.text}
                <rt>{example.reading ?? example.furigana}</rt>
              </ruby>
            ) : (
              example.text
            )}
          </span>
          {state.romaji && example.romaji && (
            <>
              {" "}
              · <span lang="ja-Latn">{example.romaji}</span>
            </>
          )}
          {" · "}
          {example.translation}
        </small>
        {example.note && <small>{example.note}</small>}
        {result && (
          <small>
            {result.mastered ? "Oldu" : "Tekrar gerekli"} · {result.attempts}{" "}
            deneme
          </small>
        )}
        {run?.character && !guidedDone && !run.done && (
          <p>
            Bu adımı tamamlamak için {run.character} karakterini çiz ve “Oldu”ya
            dokun.
          </p>
        )}
        <Options {...{ state, change }} />

        {!guidedChar &&
          !compact &&
          entries
            .map((entry, i) => ({ entry, i }))
            .filter(
              ({ entry: e }) =>
                recent.includes(e.character) ||
                state.writing[e.character]?.mastered === false,
            )
            .map(({ entry: e, i }) => (
              <button
                key={e.character}
                className="audio-button"
                disabled={saving}
                onClick={() => select(i)}
              >
                {e.character} ·{" "}
                {state.writing[e.character]?.mastered === false
                  ? "Tekrar"
                  : "Son"}
              </button>
            ))}
      </div>
      {celebrate && <Canvas3D key={"burst-" + attempt} burst />}

      {guidedChar && guidedDone ? (
        <div className="step-chain-actions">
          {nextTitle && <p className="next-step-hint">Sırada: {nextTitle}</p>}
          {onAdvance ? (
            <>
              <button className="primary" onClick={onAdvance}>
                Sıradaki Adım <ArrowRight size={18} />
              </button>
              <button className="audio-button" onClick={() => navigate("/")}>
                Şimdilik bitir
              </button>
            </>
          ) : (
            <button className="primary" onClick={() => navigate("/")}>
              Yola dön <ArrowRight size={18} />
            </button>
          )}
        </div>
      ) : (
        <>
          <DrawingCanvas
            key={attempt}
            {...{ character, guide, strokes, update }}
            feedback={outcome}
            locked={saving}
          />
          <div className="practice-actions drawing-tools">
            <button
              className="audio-button"
              aria-pressed={guide}
              onClick={() => setGuide(!guide)}
            >
              Kılavuzu {guide ? "Gizle" : "Göster"}
            </button>
            <button
              className="audio-button"
              disabled={saving || !strokes.length}
              onClick={() => update(strokes.slice(0, -1))}
            >
              Geri Al
            </button>
            <button
              className="audio-button"
              disabled={saving || !strokes.length}
              onClick={() => update([])}
            >
              Temizle
            </button>
          </div>
          <div className="practice-actions drawing-check">
            <button
              className="audio-button"
              disabled={saving || !strokes.length}
              onClick={() => void assess(false)}
            >
              Tekrar Et
            </button>
            <button
              className="audio-button practice-emphasis"
              disabled={saving || !strokes.length}
              onClick={() => void assess(true)}
            >
              Oldu
            </button>
          </div>
        </>
      )}
    </section>
  );
}
