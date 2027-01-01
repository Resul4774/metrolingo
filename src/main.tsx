import { useFilter } from "./components/Filter";
import { createRoot } from "react-dom/client";
import { useState, useEffect, useMemo, useCallback } from "react";
import { registerSW } from "virtual:pwa-register";
import {
  TrainFront,
  Flame,
  Sun,
  Moon,
  House,
  Layers,
  ChartNoAxesColumn,
  Settings,
  ChevronRight,
  ArrowRight,
  MessagesSquare,
  BriefcaseBusiness,
  Download,
  Upload,
  CloudCheck,
  Target,
  CheckCircle2,
  RotateCcw,
  BookOpen,
  Bookmark,
  PenLine,
  Vibrate,
} from "lucide-react";
import {
  loadContent,
  loadEnglishLevel,
  loadJapaneseLevel,
  loadJapaneseWriting,
  isJapaneseLevel,
  japaneseLevels,
  type JapaneseLevel,
  type JapaneseContent,
  isLazyEnglishLevel,
  lazyEnglishLevels,
  type EnglishLevelContent,
  type LazyEnglishLevel,
  missing,
  type Sound,
  type Library,
  type Card,
  type WritingLibrary,
} from "./data";
import {
  read,
  save,
  subscribe,
  type Change,
  restore,
  download,
  type State,
} from "./db/storage";
import { day, streak, queue, review, type Grade } from "./engine/srs";
import { Path } from "./data/curriculum/Path";
import {
  begin,
  loadRun,
  SessionContext,
  persist,
  type Destination,
} from "./engine/session";
import { masteryTarget } from "./modules/grammar/model";
import { recordActivity, totalActivity } from "./engine/activity";
import { stopSpeech } from "./engine/tts";
import { triggerHaptic } from "./engine/haptics";
import { Session, Options, type Round } from "./modules/flashcards/Session";
import {
  activeRoutes,
  cardPath,
  pagePaths,
  practicePaths,
} from "./modules/routes";
import {
  GrammarList,
  GrammarSession,
  type GrammarRound,
} from "./modules/grammar/Grammar";
import type { GrammarLibrary } from "./modules/grammar/model";
import { Reading } from "./modules/reading/Reading";
import {
  readingDeck,
  readingDeckId,
  type StoryLibrary,
} from "./modules/reading/model";
import {
  AudioProvider,
  AudioSettingsPanel,
  SilentToggle,
} from "./modules/practice/Audio";
import { Practice } from "./modules/practice/Practice";
import { Stats } from "./modules/stats/Stats";
import "./style.css";
import "./mobile.css";

const grammarRoute = activeRoutes.grammar;
const readingRoute = activeRoutes.reading;
const statsRoute = activeRoutes.stats;
const pages = [
  "Yol",
  "Tekrar",
  statsRoute.title,
  "Ayarlar",
  grammarRoute.title,
  readingRoute.title,
  "Pratik",
];
const grammarPage = 4;
const readingPage = 5;
const practicePage = 6;
const navigation = [
  [House, 0],
  [Layers, 1],

  [PenLine, practicePage],
  [ChartNoAxesColumn, 2],
  [Settings, 3],
] as const;
const languages = { en: "İngilizce", jp: "Japonca" };
const deckIcons: Record<string, typeof MessagesSquare> = {
  daily: MessagesSquare,
  travel: TrainFront,
  work: BriefcaseBusiness,
  b1_workplace: BriefcaseBusiness,
};
const base = import.meta.env.BASE_URL;
function pageFromPath(path: string) {
  if (path === cardPath) return 1;
  if (practicePaths.includes(path)) return practicePage;
  const index = pagePaths.indexOf(path);
  return index === -1 ? 0 : index;
}
function Flag({ jp }: { jp: boolean }) {
  return (
    <svg
      width="26"
      height="18"
      viewBox="0 0 26 18"
      style={{ borderRadius: 3 }}
      aria-hidden
    >
      {jp ? (
        <>
          <rect width="26" height="18" fill="#fff" />
          <circle cx="13" cy="9" r="5.4" fill="#bd143a" />
        </>
      ) : (
        <>
          <rect width="26" height="18" fill="#24449a" />
          {[5, 2].map((w, i) => (
            <path
              key={w}
              d="M0 0L26 18M26 0L0 18"
              stroke={i ? "#e42a48" : "white"}
              strokeWidth={w}
            />
          ))}
          {[8, 4].map((w, i) => (
            <path
              key={w}
              d="M13 0V18M0 9H26"
              stroke={i ? "#e42a48" : "white"}
              strokeWidth={w}
            />
          ))}
        </>
      )}
    </svg>
  );
}
function App({
  library: baseLibrary,
  grammar: baseGrammar,
  stories: baseStories,
  writing,
  initial,
  sounds,
}: {
  library: Library;
  grammar: GrammarLibrary;
  stories: StoryLibrary;
  writing: WritingLibrary;
  initial: State;
  sounds: Sound[];
}) {
  const [state, set] = useState(initial),
    [url, setUrl] = useState(() => location.href);
  const [temporary, warn] = useState(false);
  useEffect(() => {
    const show = () => warn(true);
    window.addEventListener("draft-unavailable", show);
    return () => window.removeEventListener("draft-unavailable", show);
  }, []);
  const currentUrl = new URL(url);
  const path = currentUrl.pathname.startsWith(base)
    ? "/" + currentUrl.pathname.slice(base.length).replace(/\/+$/, "")
    : "/";
  const page = pageFromPath(path);
  const [englishLevelsLoaded, setEnglishLevelsLoaded] = useState<
    Partial<Record<LazyEnglishLevel, EnglishLevelContent>>
  >({});
  const requestEnglishLevel = useCallback((level: LazyEnglishLevel) => {
    void loadEnglishLevel(level).then((content) =>
      setEnglishLevelsLoaded((current) =>
        current[level] ? current : { ...current, [level]: content },
      ),
    );
  }, []);
  const [japaneseLevelsLoaded, setJapaneseLevelsLoaded] = useState<
    Partial<Record<JapaneseLevel, JapaneseContent>>
  >({});
  const requestJapaneseLevel = useCallback((level: JapaneseLevel) => {
    void loadJapaneseLevel(level).then((content) =>
      setJapaneseLevelsLoaded((current) =>
        current[level] ? current : { ...current, [level]: content },
      ),
    );
  }, []);
  const runId = currentUrl.searchParams.get("run");
  const run = useMemo(
    () => (runId ? loadRun(state, runId) : undefined),
    [runId, state.lang, state.epoch],
  );
  const storyLevel = run?.story?.split("/")[1].split("-")[0].toUpperCase();
  const runLevel =
    run?.step?.split("/")[1] ??
    (isLazyEnglishLevel(storyLevel) || isJapaneseLevel(storyLevel)
      ? storyLevel
      : undefined);
  const legacyN5 = japaneseLevelsLoaded.N5?.legacyN5;
  const japaneseLibraryPage =
    state.lang === "jp" &&
    !run?.step &&
    !run?.story &&
    ([1, 2, grammarPage, readingPage].includes(page) || path === "/listening");
  const writingPage = path === "/writing";
  const [drawingKanji, setDrawingKanji] = useState<WritingLibrary["kanji"]>();
  useEffect(() => {
    if (writingPage && !drawingKanji) {
      void Promise.all(japaneseLevels.map(loadJapaneseWriting)).then((packs) =>
        setDrawingKanji(packs.flat()),
      );
    }
  }, [writingPage, drawingKanji]);
  const waitingForJapanese = japaneseLevels.some(
    (level) => !japaneseLevelsLoaded[level],
  );
  const waitingForRun =
    (state.lang === "jp" &&
      path === "/listening" &&
      !run?.step &&
      waitingForJapanese) ||
    (isLazyEnglishLevel(runLevel) && !englishLevelsLoaded[runLevel]) ||
    (isJapaneseLevel(runLevel) && !japaneseLevelsLoaded[runLevel]) ||
    (writingPage && !drawingKanji) ||
    (state.lang === "jp" &&
      run?.story &&
      !runLevel &&
      !japaneseLevelsLoaded.N5) ||
    (state.lang === "en" &&
      !run?.step &&
      run?.story &&
      !baseStories[state.lang].some(({ id }) => id === run.story) &&
      !isLazyEnglishLevel(runLevel) &&
      !englishLevelsLoaded.B1);
  useEffect(() => {
    if (isLazyEnglishLevel(runLevel)) requestEnglishLevel(runLevel);
    else if (
      page === 2 ||
      (state.lang === "en" && !run?.step && page !== 0 && page !== 3)
    )
      lazyEnglishLevels.forEach(requestEnglishLevel);
  }, [page, state.lang, run?.step, runLevel, requestEnglishLevel]);
  useEffect(() => {
    if ((state.lang === "jp" && page !== 3) || runLevel === "N5")
      requestJapaneseLevel("N5");
    if (isJapaneseLevel(runLevel)) requestJapaneseLevel(runLevel);
    if (japaneseLibraryPage) japaneseLevels.forEach(requestJapaneseLevel);
  }, [state.lang, page, runLevel, japaneseLibraryPage, requestJapaneseLevel]);
  const {
    library,
    grammar,
    stories,
    writing: writingContent,
  } = useMemo(() => {
    const contents = lazyEnglishLevels.flatMap(
      (level) => englishLevelsLoaded[level] ?? [],
    );
    const japanese = japaneseLevels.flatMap(
      (level) => japaneseLevelsLoaded[level] ?? [],
    );
    return {
      writing: {
        ...writing,
        kanji: drawingKanji ?? japanese.flatMap((pack) => pack.kanji),
      },
      library: {
        ...baseLibrary,
        en: [...baseLibrary.en, ...contents.flatMap((pack) => pack.decks)],
        jp: [...baseLibrary.jp, ...japanese.flatMap((pack) => pack.decks)],
      },
      grammar: {
        ...baseGrammar,
        en: [...baseGrammar.en, ...contents.flatMap((pack) => pack.lessons)],
        jp: [...baseGrammar.jp, ...japanese.flatMap((pack) => pack.lessons)],
      },
      stories: {
        ...baseStories,
        en: [...baseStories.en, ...contents.flatMap((pack) => pack.stories)],
        jp: [...baseStories.jp, ...japanese.flatMap((pack) => pack.stories)],
      },
    };
  }, [
    baseLibrary,
    baseGrammar,
    baseStories,
    englishLevelsLoaded,
    japaneseLevelsLoaded,
    drawingKanji,
    writing,
  ]);
  const round = run?.round,
    grammarRound = run?.grammar;
  function sync(s: State) {
    set((old) => (s.revision > old.revision ? s : old));
  }
  useEffect(() => subscribe(() => void read().then(sync)), []);
  useEffect(() => {
    if (state.audio.silent) stopSpeech();
  }, [state.audio.silent]);
  useEffect(() => stopSpeech(), [state.lang, state.epoch]);
  const [ready, offline] = useState(false),
    [now, time] = useState(Date.now);
  useEffect(() => {
    registerSW({ onOfflineReady: () => offline(true) });
    navigator.serviceWorker?.ready.then(() => offline(true));
    const tick = () => time(Date.now());
    const timer = setInterval(tick, 15000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (!run && page === readingPage && window.history.state?.story) {
      const id = window.history.state.story;
      const focusTile = () =>
        document
          .getElementById("story-" + id)
          ?.scrollIntoView({ block: "center" });
      requestAnimationFrame(focusTile);
    }
    if (location.hash === "#audio")
      document.getElementById("audio")?.scrollIntoView();
  }, [url]);
  useEffect(() => {
    function back() {
      stopSpeech();
      setUrl(location.href);
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  function navigate(path: string, replace = false) {
    stopSpeech();
    const href = base + path.slice(1);
    if (href !== location.pathname + location.search + location.hash)
      window.history[replace ? "replaceState" : "pushState"](
        run?.step && href === base ? { station: run.step } : null,
        "",
        href,
      );
    setUrl(location.href);
  }
  function go(next: number) {
    navigate(pagePaths[next]);
  }
  function open(target: Destination) {
    if (target.step && page === 0)
      window.history.replaceState({ station: target.step }, "");
    const session = begin(state, target);
    if (target.grammar && path !== "/grammar") navigate("/grammar");
    if (target.story && path !== "/reading") navigate("/reading");
    navigate(target.path + "?run=" + session.id);
  }
  function resume() {
    const r = loadRun(state, null);
    if (r && !r.done) {
      if (r.grammar || r.story) navigate(r.path);
      navigate(r.path + "?run=" + r.id);
    }
  }
  function start(round: Round) {
    if (round.cards.length) open({ title: round.name, path: "/cards", round });
  }
  function startGrammar(grammar: GrammarRound) {
    if (grammar.turns.length)
      open({ title: grammar.title, path: "/grammar", grammar });
  }
  const { lang, progress, history, light } = state,
    jp = lang === "jp";
  const personal = readingDeck(state.reading, lang);
  const decks = personal.cards.length
      ? [...library[lang], personal]
      : library[lang],
    cards = decks.flatMap((d) => d.cards);
  const search = useFilter("Deste veya kelime ara");
  const filteredDecks = (jp && legacyN5 ? [legacyN5, ...decks] : decks).filter(
    (d) =>
      page === 0 ||
      search.matches(d.name, d.id) ||
      d.cards.some((c) =>
        search.matches(c.front, c.meaning, c.romaji, c.furigana),
      ),
  );
  const loadingDecks = jp
    ? waitingForJapanese
    : lazyEnglishLevels.some((l) => !englishLevelsLoaded[l]);
  const daily = history[lang],
    today = daily[day()] ?? 0;
  const learned = (c: Card) => progress[c.id]?.reps > 0;
  const count = cards.filter(learned).length,
    due = cards.filter((c) => progress[c.id]?.due <= now).length;
  const change: Change = async (update, finish = false, turn) => {
    try {
      const next = await save(
        state,
        (current) => {
          let result = current;
          if (typeof update === "function") result = update(current);
          else {
            // Settings buttons submit snapshots. Only copy fields the button changed.
            result = { ...current, audio: { ...current.audio } };
            for (const k of [
              "light",
              "romaji",
              "furigana",
              "lang",
              "haptics",
            ] as const)
              if (update[k] !== state[k])
                Object.assign(result, { [k]: update[k] });
            for (const k of ["silent", "autoplay", "rate"] as const)
              if (update.audio[k] !== state.audio[k])
                Object.assign(result.audio, { [k]: update.audio[k] });
          }
          if (finish && run?.step)
            result = {
              ...result,
              completed: { ...result.completed, [run.step]: true },
            };
          return result;
        },
        false,
        run && turn !== undefined ? { run: run.id, turn } : undefined,
      );
      if (finish && run) {
        run.done = true;
        persist(state, run);
      }
      if (next.lang !== lang) {
        stopSpeech();
        if (page === practicePage) navigate("/practice", true);
        else if (run) go(0);
      }
      sync(next);
      time(Date.now());
      return true;
    } catch (e) {
      alert(
        e instanceof Error && e.message.startsWith("Çalışman")
          ? e.message
          : "Kaydedilemedi. Cihazdaki boş alanı kontrol et.",
      );
      return false;
    }
  };
  async function undoRating(previous: State, turn: number) {
    if (!run || state.revision !== previous.revision + 1) return false;
    try {
      const restored = await save(state, () => previous, false, {
        run: run.id,
        turn,
        undo: true,
      });
      run.done = false;
      persist(restored, run);
      sync(restored);
      return true;
    } catch {
      alert("Puan geri alınamadı. Çalışman değişmiş olabilir.");
      return false;
    }
  }
  function rate(card: Card, g: Grade, index: number) {
    const date = day();
    return change(
      (current) => ({
        ...current,
        progress: {
          ...current.progress,
          [card.id]: review(current.progress[card.id], g),
        },
        activity: recordActivity(current.activity, lang, date),
        history: recordActivity(current.history, lang, date),
      }),
      index + 1 === round?.cards.length,
      index,
    );
  }
  const pending = grammar[lang].flatMap((lesson) =>
    lesson.exercises
      .filter((e) => state.grammar.mistakes[e.id]?.streak < masteryTarget)
      .map((exercise) => ({ lesson, exercise })),
  );
  const hard = cards.filter((c) => progress[c.id]?.reps === 0);
  const actions = (
    <div className="review-actions">
      {due > 0 && (
        <button
          className="audio-button practice-emphasis"
          onClick={() =>
            start({
              name: "Bugünkü tekrar",
              cards: queue(
                cards.filter((c) => progress[c.id]?.due <= now),
                progress,
              ),
            })
          }
        >
          {due} kartı şimdi tekrar et
        </button>
      )}
      {hard.length > 0 && (
        <button
          className="audio-button"
          onClick={() => start({ name: "Takıldığın kartlar", cards: hard })}
        >
          Takıldığın kartları yeniden dene · {hard.length}
        </button>
      )}
      <button
        className="audio-button"
        disabled={!pending.length}
        onClick={() =>
          startGrammar({
            kind: "review",
            title: "Hatalı Soruları Tekrar Et",
            turns: pending,
          })
        }
      >
        {pending.length} dil bilgisi hatanı tekrar et
      </button>
    </div>
  );
  function availableCards(items: Card[]) {
    return queue(
      items.filter((c) => !progress[c.id] || progress[c.id].due <= now),
      progress,
    );
  }
  function deckRound(name: string, items: Card[]) {
    const ready = availableCards(items);
    if (ready.length) start({ name, cards: ready });
    else if (
      confirm(
        "Bu destede zamanı gelen kart kalmadı. Erken tekrar yapmak ister misin?",
      )
    )
      start({ name, cards: queue(items, progress) });
  }
  function tour() {
    const mixed = Array.from(
      { length: Math.max(...decks.map((d) => d.cards.length)) },
      (_, i) => decks.map((d) => d.cards[i]).filter(Boolean),
    ).flat();
    const today = availableCards(mixed).slice(0, 10);
    if (today.length)
      start({ name: today.length + " Kartlık Metro Turu", cards: today });
    else deckRound("Erken tekrar", queue(mixed, progress).slice(0, 10));
  }
  async function upload(file: File) {
    try {
      const s = await restore(file);
      if (
        confirm(
          "Mevcut ilerlemen ve ayarların bu yedekle değiştirilecek. Devam edilsin mi?",
        )
      ) {
        sync(await save(state, () => s, true));
        alert("Yedek geri yüklendi.");
      }
    } catch (e) {
      alert(
        e instanceof Error && /^(Dinleme|Çalışman)/.test(e.message)
          ? e.message
          : "Bu dosya geçerli bir MetroLingo yedeği değil.",
      );
    }
  }
  return (
    <SessionContext.Provider value={{ state, run }}>
      <AudioProvider settings={state.audio}>
        <div className={light ? "app light" : "app"}>
          {round ? (
            <Session
              key={runId}
              retry={start}
              {...{ round, state, change, rate, undoRating }}
              close={() => {
                go(0);
              }}
            />
          ) : grammarRound ? (
            <GrammarSession
              key={runId}
              round={grammarRound}
              {...{ state, change }}
              guided={Boolean(run?.step)}
              close={() => navigate(run?.step ? "/" : "/grammar", true)}
            />
          ) : (
            <>
              <main>
                <header className="row">
                  <div className="brand">
                    <span>
                      <TrainFront size={24} strokeWidth={2.5} />
                    </span>
                    Metro<b>Lingo</b>
                  </div>
                  <div className="flex gap-3 items-center">
                    <div className="streak">
                      <Flame fill="#ff9138" color="#ff9138" size={19} />
                      {streak(totalActivity(state.activity))} gün
                    </div>
                    <button
                      className="square"
                      aria-label={light ? "Koyu temaya geç" : "Açık temaya geç"}
                      onClick={() => change({ ...state, light: !light })}
                    >
                      {light ? <Moon /> : <Sun />}
                    </button>
                  </div>
                </header>
                {page !== 3 && <SilentToggle {...{ state, change }} />}
                <div className="langs">
                  {(["en", "jp"] as const).map((l) => (
                    <button
                      key={l}
                      aria-pressed={lang === l}
                      onClick={() => change({ ...state, lang: l })}
                    >
                      <Flag jp={l === "jp"} />
                      {languages[l]}{" "}
                      <span>({l === "en" ? "A1-C1" : "Kana–N1"})</span>
                    </button>
                  ))}
                </div>
                {temporary && (
                  <p role="alert">
                    Cihazda yer açana kadar yarım kalan turunu yalnızca bu
                    sekmede sürdürebilirsin.
                  </p>
                )}
                {missing.length > 0 && (
                  <aside className="practice-notice">
                    {missing.map((item) => (
                      <p key={item}>
                        {item} paketi eksik. Bağlantın olduğunda tekrar dene.
                      </p>
                    ))}
                    <button
                      className="audio-button"
                      onClick={() => location.reload()}
                    >
                      Yeniden dene
                    </button>
                  </aside>
                )}
                {page === 0 ? (
                  <Path
                    key={lang}
                    {...{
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
                    }}
                  />
                ) : (
                  page !== readingPage &&
                  page !== practicePage && <h1>{pages[page]}</h1>
                )}
                {page === 1 && (
                  <>
                    {actions}
                    {search.bar}
                    {loadingDecks ? (
                      <p role="status">Desteler yükleniyor…</p>
                    ) : (
                      !filteredDecks.length && (
                        <p role="status">Deste bulunamadı.</p>
                      )
                    )}
                  </>
                )}
                {page === 0 && (
                  <button
                    className="primary"
                    disabled={!cards.length}
                    onClick={tour}
                  >
                    Tura Başla <ArrowRight />
                  </button>
                )}
                {page === 0 && (
                  <section className="stats panel">
                    <div className="goal">
                      <div className="row">
                        <strong>
                          <Target /> Günlük hedef
                        </strong>
                        <span>
                          <b>{today}</b> / 10 kart
                        </span>
                      </div>
                      <small>Her değerlendirme hedefe bir kart ekler.</small>
                      <progress max="10" value={Math.min(today, 10)} />
                    </div>
                    <div className="numbers">
                      {(
                        [
                          [CheckCircle2, count, "Çalışılan"],
                          [RotateCcw, due, "Tekrar bekleyen"],
                        ] as const
                      ).map(([Icon, n, label]) => (
                        <div key={label}>
                          <i>
                            <Icon />
                          </i>
                          <div>
                            <b>{n}</b>
                            <small>{label}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
                {page === 0 && (
                  <div className="row sectionTitle">
                    <h2>Destelerim</h2>
                    <button onClick={() => go(1)}>
                      Tümünü gör <ChevronRight size={17} />
                    </button>
                  </div>
                )}
                {page < 2 && (
                  <div className="decks">
                    {filteredDecks.map(({ id, name, cards }) => {
                      const Icon = deckIcons[id] ?? Layers,
                        total = cards.filter(learned).length;
                      return (
                        <button
                          key={id}
                          className="deck panel"
                          onClick={() => deckRound(name, cards)}
                        >
                          <i>
                            {id === readingDeckId ? (
                              <Bookmark />
                            ) : jp ? (
                              id.startsWith("n") ? (
                                <BookOpen />
                              ) : id === "hiragana" ? (
                                "あ"
                              ) : (
                                "ア"
                              )
                            ) : (
                              <Icon />
                            )}
                          </i>
                          <div>
                            <strong>{name}</strong>
                            <small>
                              {cards.length} kart
                              {page !== 0 ? " · " + total + " öğrenildi" : ""}
                            </small>
                            {page !== 0 && (
                              <progress value={total} max={cards.length} />
                            )}
                          </div>
                          <ChevronRight size={20} />
                        </button>
                      );
                    })}
                  </div>
                )}
                {page === 1 && (
                  <button
                    className="primary"
                    disabled={!cards.length}
                    onClick={tour}
                  >
                    10 Kartlık Metro Turu <ArrowRight />
                  </button>
                )}
                {page === 2 && (
                  <>
                    {actions}
                    <Stats {...{ state, library, grammar, stories, now }} />
                  </>
                )}
                {(page === practicePage || page === readingPage) &&
                  waitingForRun && <p role="status">İçerik yükleniyor…</p>}
                {page === practicePage && !waitingForRun && (
                  <Practice
                    key={url + lang + state.epoch}
                    {...{ sounds, open, run, navigate, path }}
                    {...{ library, stories, state, change }}
                    writing={writingContent}
                  />
                )}
                {page === grammarPage && !!grammar[lang].length && (
                  <GrammarList
                    lessons={grammar[lang]}
                    state={state}
                    start={startGrammar}
                  />
                )}
                {page === readingPage && !waitingForRun && (
                  <Reading
                    key={url + lang + state.epoch}
                    storyId={run?.story}
                    open={open}
                    guided={Boolean(run?.step)}
                    back={() => {
                      navigate(run?.step ? "/" : "/reading", true);
                      if (!run?.step)
                        window.history.replaceState({ story: run?.story }, "");
                    }}
                    stories={stories[lang]}
                    {...{ state, change }}
                  />
                )}
                {page === 3 && (
                  <>
                    <AudioSettingsPanel {...{ state, change }} />
                    <section className="panel settings">
                      <h2>Görünüm</h2>
                      <button
                        onClick={() => change({ ...state, light: !light })}
                      >
                        {light ? <Sun /> : <Moon />}
                        {light ? "Açık" : "Koyu"} tema{" "}
                        <ChevronRight className="ml-auto" />
                      </button>
                      <button
                        aria-pressed={state.haptics}
                        onClick={() => {
                          const next = !state.haptics;
                          if (next) triggerHaptic("correct", true);
                          void change({ ...state, haptics: next });
                        }}
                      >
                        <Vibrate />
                        Titreşim Geri Bildirimi ·{" "}
                        {state.haptics ? "Açık" : "Kapalı"}
                      </button>
                      <strong>Japonca okuma yardımı</strong>
                      <small>
                        Bu ayarlar okunuş etiketlerini değiştirir. Kana
                        kartlarında ipucunu yalnızca arka yüzde görürsün.
                      </small>
                      <Options state={state} change={change} />
                    </section>
                    <section className="panel settings">
                      <h2>Yedekleme</h2>
                      <small>
                        Kart, dil bilgisi, okuma, çizim ve dinleme ilerlemen,
                        günlük etkinliklerin ve ayarların yedeğe dâhildir.
                      </small>
                      <button onClick={async () => download(await read())}>
                        <Download /> İlerlemeyi Yedekle (JSON İndir)
                      </button>
                      <label>
                        <Upload /> Yedekten Geri Yükle (JSON Yükle)
                        <input
                          className="sr-only"
                          type="file"
                          accept=".json,application/json"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) upload(file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </section>
                  </>
                )}
                {page !== practicePage && (
                  <div className="shortcuts">
                    {[grammarPage, readingPage].map((i) => (
                      <button
                        key={i}
                        className="audio-button"
                        aria-current={page === i ? "page" : undefined}
                        onClick={() => go(i)}
                      >
                        {pages[i]}
                      </button>
                    ))}
                  </div>
                )}
                <footer>
                  <CloudCheck size={17} />
                  {ready
                    ? "Çevrimdışı kullanıma hazır"
                    : "Çevrimdışı kullanım hazırlanıyor…"}
                </footer>
              </main>
              <nav>
                <div>
                  {navigation.map(([Icon, i]) => (
                    <button
                      key={i}
                      aria-current={
                        (page === 4 || page === 5 ? 0 : page) === i
                          ? "page"
                          : undefined
                      }
                      onClick={() => go(i)}
                    >
                      <Icon size={23} />
                      {pages[i]}
                    </button>
                  ))}
                </div>
              </nav>
            </>
          )}
        </div>
      </AudioProvider>
    </SessionContext.Provider>
  );
}
const root = createRoot(document.getElementById("root")!);
async function bootstrap() {
  const [db, content] = await Promise.allSettled([read(), loadContent()]);
  if (db.status !== "fulfilled" || content.status !== "fulfilled")
    throw Error();
  root.render(<App initial={db.value} {...content.value} />);
}
bootstrap().catch(() =>
  root.render(
    <button
      style={{ color: "white", padding: 32 }}
      onClick={() => location.reload()}
    >
      İçerik açılamadı. Tarayıcı depolamasını kontrol edip tekrar dene.
    </button>,
  ),
);
