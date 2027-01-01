import { Canvas3D } from "../../components/Canvas3D";
import { useEffect, useState } from "react";
import { ArrowRight, Check, ChevronRight, Route } from "lucide-react";
import type { State } from "../../db/storage";
import type { Deck, Library, Sound } from "..";
import {
  isJapaneseLevel,
  japaneseLevels,
  isLazyEnglishLevel,
  type JapaneseLevel,
  type LazyEnglishLevel,
} from "..";
import type { StoryLibrary } from "../../modules/reading/model";
import type { GrammarLibrary } from "../../modules/grammar/model";
import { loadRun, type Destination } from "../../engine/session";

type CardRange = {
  deck?: string;
  first?: number;
  end?: number;
};
type Unit = CardRange & {
  title: string;
  modes?: string[];
  extraCards?: CardRange[];
  lessons?: string[];
  stories?: string[];
  drawing?: string;
};
const registry = import.meta.glob<Unit[]>("./*.ts", { import: "default" });
const levels = {
  en: ["A1", "A2", "B1", "B2", "C1"],
  jp: ["Kana", ...japaneseLevels],
};
type Props = {
  state: State;
  library: Library;
  grammar: GrammarLibrary;
  stories: StoryLibrary;
  sounds: Sound[];
  open: (d: Destination) => void;
  resume: () => void;
  englishLevelsLoaded: Partial<Record<LazyEnglishLevel, unknown>>;
  requestEnglishLevel: (level: LazyEnglishLevel) => void;
  legacyN5?: Deck;
  japaneseLevelsLoaded: Partial<Record<JapaneseLevel, unknown>>;
  requestJapaneseLevel: (level: JapaneseLevel) => void;
};
export function Path({
  state,
  library,
  grammar,
  stories,
  sounds,
  open,
  resume,
  englishLevelsLoaded,
  requestEnglishLevel,
  japaneseLevelsLoaded,
  legacyN5,
  requestJapaneseLevel,
}: Props) {
  const { lang, completed } = state;
  const options = levels[lang];
  const [level, select] = useState(() => {
    try {
      return (
        options.find((l) => l === localStorage.getItem("level/" + lang)) ??
        options[0]
      );
    } catch {
      return options[0];
    }
  });
  const [loaded, set] = useState<{ level: string; units: Unit[] }>();
  const [error, fail] = useState(false);
  const active = level;
  const loader = registry["./" + active + ".ts"];
  const lazyLevel = isLazyEnglishLevel(level) ? level : undefined;
  const japaneseLevel = isJapaneseLevel(level) ? level : undefined;
  const loadingContent =
    (lazyLevel && !englishLevelsLoaded[lazyLevel]) ||
    (japaneseLevel && !japaneseLevelsLoaded[japaneseLevel]);
  useEffect(() => {
    if (lazyLevel && loadingContent) requestEnglishLevel(lazyLevel);
  }, [lazyLevel, loadingContent, requestEnglishLevel]);
  useEffect(() => {
    if (japaneseLevel && loadingContent) requestJapaneseLevel(japaneseLevel);
  }, [japaneseLevel, loadingContent, requestJapaneseLevel]);
  useEffect(() => {
    let current = true;
    fail(false);
    loader?.()
      .then((data) => {
        if (current) set({ level: active, units: data });
      })
      .catch(() => {
        if (current) fail(true);
      });
    return () => {
      current = false;
    };
  }, [active, loader]);
  const units = loaded?.level === active && !loadingContent ? loaded.units : [];
  const path = units.map((unit, i) => {
    const steps: Destination[] = [];
    const prefix = lang + "/" + active + "/" + i + "/";
    function add(d: Destination, id: string) {
      steps.push({ ...d, step: prefix + id });
    }
    const cardGroups = [unit, ...(unit.extraCards ?? [])].map(
      ({ deck, first, end }, index) => {
        const source =
          deck === "n5" ? legacyN5 : library[lang].find((d) => d.id === deck);
        return {
          index,
          name: source?.name,
          cards: source?.cards.slice(first, end) ?? [],
        };
      },
    );
    for (const { index, name, cards } of cardGroups) {
      if (!cards.length) continue;
      add(
        {
          path: "/cards",
          title: `Kelime · ${name} · ${cards.length} kart`,
          round: { name: unit.title, cards },
        },
        index === 0 ? "cards" : `cards-${index + 1}`,
      );
    }
    const lessons = (unit.lessons ?? []).flatMap((id) =>
      grammar[lang].filter((lesson) => lesson.id === `${lang}/${id}`),
    );
    const turns = lessons.flatMap((lesson) => {
      const turns = lesson.exercises.map((exercise) => ({ lesson, exercise }));
      add(
        {
          title: "Dil bilgisi · " + lesson.title,
          path: "/grammar",
          grammar: { kind: "lesson", title: lesson.title, turns },
        },
        lesson.id,
      );
      return turns;
    });
    const unitStories = stories[lang].filter((s) =>
      unit.stories?.includes(s.id.split("/")[1]),
    );
    for (const story of unitStories)
      add(
        {
          title: "Mini hikâye · " + story.titleTr,
          path: "/reading",
          story: story.id,
        },
        story.id,
      );
    const wordIds = cardGroups.flatMap(({ cards }) =>
      cards.map(({ id }) => id),
    );
    if (unit.drawing && japaneseLevel)
      add(
        {
          title: "Çizim · " + unit.drawing,
          path: "/writing",
          mode: japaneseLevel,
          character: unit.drawing,
        },
        "draw",
      );
    if (!unit.modes && (wordIds.length || unitStories.length))
      add(
        {
          title: "Dinleme · 5 soru",
          path: "/listening",
          mode: "start",
          listening: { wordIds, storyIds: unitStories.map(({ id }) => id) },
        },
        "listen",
      );
    unit.modes?.forEach((mode, n) => {
      if (
        ["Hiragana", "Katakana"].includes(mode) &&
        !library.jp.some((d) => d.name === mode)
      )
        return;
      if (
        [
          "Dakuten",
          "Handakuten",
          "Birleşik Sesler",
          "Gerçek Kelime Okuma",
        ].includes(mode) &&
        !sounds.length
      )
        return;
      if (
        !library.jp.some((d) => d.id === "hiragana" || d.id === "katakana") &&
        (i === 0 || n >= 4)
      )
        return;
      add(
        { path: mode === "Çizim" ? "/writing" : "/kana", mode, title: mode },
        String(n),
      );
    });
    if (turns.length)
      add(
        {
          title: "Ünite Testi",
          path: "/grammar",
          grammar: {
            title: "Ünite Testi · " + unit.title,
            kind: "mix",
            turns: turns.filter(
              (_, j) => j % 2 === i % 2 || turns.length === 4,
            ),
          },
        },
        "test",
      );
    return { ...unit, steps };
  });
  const all = path.flatMap((u) => u.steps);
  const next = all.find((d) => !completed[d.step!]);
  const last = loadRun(state, null);
  const pending =
    last &&
    !last.done &&
    (!last.step || last.step.startsWith(`${lang}/${active}/`)) &&
    (!last.story || stories[lang].some((s) => s.id === last.story))
      ? last
      : undefined;
  const target = pending ?? next ?? all[0];
  const activeStep = pending?.step ?? next?.step;
  const current = path.findIndex((u) =>
    u.steps.some((s) => s.step === activeStep),
  );
  useEffect(() => {
    const station = window.history.state?.station;
    if (!station || !units.length) return;
    const button = document.getElementById("station-" + station);
    if (button) {
      const frame = requestAnimationFrame(() => {
        const target = button.offsetHeight ? button : button.closest(".unit");
        target?.scrollIntoView({ block: "center" });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [active, units.length]);
  const [expanded, expand] = useState<Record<number, boolean>>({});
  function jump() {
    expand((prev) => ({ ...prev, [current]: true }));
    requestAnimationFrame(() =>
      document
        .getElementById("unit-" + current)
        ?.scrollIntoView({ block: "start" }),
    );
  }
  return (
    <>
      {target && (
        <section className="hero">
          <Canvas3D />
          <div className="heroText">
            <span className="tag">
              <Route size={16} /> Yol Haritası
            </span>
            <h1>Kaldığın Yerden Devam Et</h1>
            <strong>{target.title}</strong>
            <button
              aria-label="Kaldığın Yerden Devam Et"
              onClick={() => (pending ? resume() : open(target))}
            >
              {pending ? "Devam Et" : next ? "Adıma Başla" : "Yeniden Çalış"}{" "}
              <ArrowRight size={18} />
            </button>
          </div>
        </section>
      )}
      <div className="route-map">
        <div className="level-bar">
          <div className="levels" aria-label="Seviye">
            {options.map((l) => (
              <button
                className="audio-button"
                aria-pressed={l === level}
                key={l}
                onClick={() => {
                  try {
                    localStorage.setItem("level/" + lang, l);
                  } catch {}
                  expand({});
                  select(l);
                }}
              >
                {l}
              </button>
            ))}
          </div>
          {current >= 0 && (
            <button className="jump" onClick={jump}>
              Aktif Üniteye Git <ArrowRight size={16} />
            </button>
          )}
        </div>
        {error ? (
          <p>{level} yol haritası yüklenemedi.</p>
        ) : loadingContent ? (
          <p role="status">{level} içeriği yükleniyor…</p>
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
                    {level} · Ünite {i + 1}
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
    </>
  );
}
