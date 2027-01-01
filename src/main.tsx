import { createRoot } from "react-dom/client";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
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
  ChevronDown,
  ChevronRight,
  Download,
  Upload,
  CloudCheck,
  PenLine,
  Vibrate,
  Volume2,
  VolumeX,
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
  buildLevelPath,
  loadCurriculumUnits,
  readSavedLevel,
  saveLevel,
  type Unit,
} from "./data/curriculum/builder";
import {
  adaptStepForSilentMode,
  buildDailyPlaylist,
  readSavedTempo,
  saveTempo,
  type Tempo,
} from "./engine/playlist";
import { scopeDecksForLevel } from "./engine/scope";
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
import {
  Session,
  Options,
  type RateOptions,
  type Round,
} from "./modules/flashcards/Session";
import { UnitTestSession } from "./modules/unit-test/UnitTest";
import { ReviewView } from "./modules/flashcards/ReviewView";
import {
  activeRoutes,
  cardPath,
  pagePaths,
  practicePaths,
} from "./modules/routes";
import {
  GrammarSession,
  type GrammarRound,
} from "./modules/grammar/Grammar";
import type { GrammarLibrary } from "./modules/grammar/model";
import {
  readingDeck,
  type StoryLibrary,
} from "./modules/reading/model";
import {
  AudioProvider,
  AudioSettingsPanel,
} from "./modules/practice/Audio";
import { Practice } from "./modules/practice/Practice";
import { Stats } from "./modules/stats/Stats";
import "./style.css";
import "./mobile.css";

const grammarRoute = activeRoutes.grammar;
const readingRoute = activeRoutes.reading;
const statsRoute = activeRoutes.stats;
const pages = [
  "Bugün",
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
] as const;
const languages = { en: "İngilizce", jp: "Japonca" };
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
      width="20"
      height="14"
      viewBox="0 0 26 18"
      style={{ borderRadius: 2 }}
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
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const show = () => warn(true);
    window.addEventListener("draft-unavailable", show);
    return () => window.removeEventListener("draft-unavailable", show);
  }, []);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!langMenuRef.current?.contains(e.target as Node))
        setLangMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLangMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [langMenuOpen]);

  const [activeLevels, setActiveLevels] = useState<{ en: string; jp: string }>(
    () => ({
      en: readSavedLevel("en"),
      jp: readSavedLevel("jp"),
    }),
  );
  const activeLevel = activeLevels[state.lang];
  const selectActiveLevel = useCallback(
    (level: string) => {
      saveLevel(state.lang, level);
      setActiveLevels((prev) => ({ ...prev, [state.lang]: level }));
    },
    [state.lang],
  );

  const [tempo, setTempo] = useState<Tempo>(readSavedTempo);
  const selectTempo = useCallback((next: Tempo) => {
    saveTempo(next);
    setTempo(next);
  }, []);

  const currentUrl = new URL(url);
  const path = currentUrl.pathname.startsWith(base)
    ? "/" + currentUrl.pathname.slice(base.length).replace(/\/+$/, "")
    : "/";
  const page = pageFromPath(path);
  const inPracticeHub =
    page === practicePage || page === grammarPage || page === readingPage;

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
    ([1, 2, grammarPage, readingPage].includes(page) ||
      path === "/listening" ||
      path === "/shadowing");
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
      (path === "/listening" || path === "/shadowing") &&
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

  const curriculumLevel = runLevel ?? activeLevel;

  useEffect(() => {
    if (isLazyEnglishLevel(runLevel)) requestEnglishLevel(runLevel);
    else if (page === 0 && state.lang === "en" && isLazyEnglishLevel(activeLevel))
      requestEnglishLevel(activeLevel);
    else if (
      page === 2 ||
      (state.lang === "en" && !run?.step && page !== 0 && page !== 3)
    )
      lazyEnglishLevels.forEach(requestEnglishLevel);
  }, [page, state.lang, run?.step, runLevel, activeLevel, requestEnglishLevel]);

  useEffect(() => {
    if ((state.lang === "jp" && page !== 3) || runLevel === "N5")
      requestJapaneseLevel("N5");
    if (isJapaneseLevel(runLevel)) requestJapaneseLevel(runLevel);
    if (page === 0 && state.lang === "jp" && isJapaneseLevel(activeLevel))
      requestJapaneseLevel(activeLevel);
    if (japaneseLibraryPage) japaneseLevels.forEach(requestJapaneseLevel);
  }, [
    state.lang,
    page,
    runLevel,
    activeLevel,
    japaneseLibraryPage,
    requestJapaneseLevel,
  ]);

  // Load active curriculum units on demand (never on Settings or unrelated levels).
  const [loadedUnits, setLoadedUnits] = useState<{
    level: string;
    units: Unit[];
  }>();
  const [curriculumError, setCurriculumError] = useState(false);
  const needCurriculum = page === 0 || Boolean(run?.step);
  useEffect(() => {
    if (!needCurriculum) return;
    let current = true;
    setCurriculumError(false);
    loadCurriculumUnits(curriculumLevel)
      .then((units) => {
        if (current) setLoadedUnits({ level: curriculumLevel, units });
      })
      .catch(() => {
        if (current) setCurriculumError(true);
      });
    return () => {
      current = false;
    };
  }, [needCurriculum, curriculumLevel]);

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
    grammarRound = run?.grammar,
    unitTestRound = run?.unitTest;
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
  function navigate(targetPath: string, replace = false) {
    stopSpeech();
    setLangMenuOpen(false);
    const href = base + targetPath.slice(1);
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

  const { lang, progress, light } = state,
    jp = lang === "jp";
  const personal = readingDeck(state.reading, lang);
  // Omit the redundant legacyN5 duplicate deck view; all 60 legacy cards live inside the 6 themed N5 decks.
  const decks = personal.cards.length
    ? [...library[lang], personal]
    : library[lang];
  const cards = decks.flatMap((d) => d.cards);

  const loadingDecks = jp
    ? waitingForJapanese
    : lazyEnglishLevels.some((l) => !englishLevelsLoaded[l]);
  // Unified daily goal: drive from state.activity[lang] so every activity counts.
  const todayActivity = state.activity[lang][day(new Date(now))] ?? 0;
  const streakCount = streak(totalActivity(state.activity));
  const learned = (c: Card) => progress[c.id]?.reps > 0;
  const count = cards.filter(learned).length,
    due = cards.filter((c) => progress[c.id]?.due <= now).length;

  const loadingActiveCurriculum =
    (isLazyEnglishLevel(curriculumLevel) &&
      !englishLevelsLoaded[curriculumLevel]) ||
    (isJapaneseLevel(curriculumLevel) && !japaneseLevelsLoaded[curriculumLevel]);

  const builtPath = useMemo(() => {
    if (loadedUnits?.level !== curriculumLevel || loadingActiveCurriculum)
      return [];
    return buildLevelPath({
      lang,
      active: curriculumLevel,
      units: loadedUnits.units,
      library,
      grammar,
      stories,
      sounds,
      legacyN5,
    });
  }, [
    loadedUnits,
    curriculumLevel,
    loadingActiveCurriculum,
    lang,
    library,
    grammar,
    stories,
    sounds,
    legacyN5,
  ]);

  const dailyPlaylist = useMemo(() => {
    if (page !== 0 || !builtPath.length) return undefined;
    return buildDailyPlaylist({
      state,
      activeLevel,
      path: builtPath,
      library,
      grammar,
      stories,
      tempo,
      now,
    });
  }, [
    page,
    builtPath,
    state,
    activeLevel,
    library,
    grammar,
    stories,
    tempo,
    now,
  ]);

  const lastRun = loadRun(state, null);
  const pendingRun =
    lastRun &&
    !lastRun.done &&
    (!lastRun.step || lastRun.step.startsWith(`${lang}/${activeLevel}/`)) &&
    (!lastRun.story || stories[lang].some((s) => s.id === lastRun.story))
      ? lastRun
      : undefined;

  // Resolve next chained step for either an active Daily Playlist or a guided Yol unit step.
  const nextDestination = useMemo<Destination | undefined>(() => {
    if (!run) return undefined;
    if (run.playlist) {
      const nextIdx = run.playlist.index + 1;
      if (nextIdx >= run.playlist.items.length) return undefined;
      const rawNext = run.playlist.items[nextIdx];
      const nextPlaylist = { ...run.playlist, index: nextIdx };
      if (rawNext.recap && rawNext.round) {
        // Refresh lock-in recap cards to prioritize any cards missed during earlier stages.
        const fallback = rawNext.round.cards;
        const limit = fallback.length;
        const seen = new Set<string>();
        const refreshed: Card[] = [];
        const addCard = (card: Card) => {
          if (!seen.has(card.id) && refreshed.length < limit) {
            seen.add(card.id);
            refreshed.push(card);
          }
        };
        for (const card of cards) {
          if (state.progress[card.id]?.reps === 0) addCard(card);
        }
        for (const card of fallback) addCard(card);
        return {
          ...rawNext,
          round: { ...rawNext.round, cards: refreshed },
          playlist: nextPlaylist,
        };
      }
      const unit = builtPath.find((u) =>
        u.steps.some((s) => s.step === rawNext.step),
      );
      const adapted = adaptStepForSilentMode(
        rawNext,
        unit,
        state,
        library,
        stories,
        run.playlist.tempo,
      );
      return { ...adapted, playlist: nextPlaylist };
    }
    if (run.step && builtPath.length) {
      const allSteps = builtPath.flatMap((u) => u.steps);
      const currentIdx = allSteps.findIndex((s) => s.step === run.step);
      if (currentIdx >= 0 && currentIdx + 1 < allSteps.length) {
        const rawNext = allSteps[currentIdx + 1];
        const unit = builtPath.find((u) =>
          u.steps.some((s) => s.step === rawNext.step),
        );
        return adaptStepForSilentMode(
          rawNext,
          unit,
          state,
          library,
          stories,
          tempo,
        );
      }
    }
    return undefined;
  }, [run, builtPath, cards, state, library, stories, tempo]);

  const advanceStep = nextDestination
    ? () => open(nextDestination)
    : undefined;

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
              "sfx",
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
  function rate(card: Card, g: Grade, index: number, opts?: RateOptions) {
    const date = day();
    const shouldCount = opts?.countActivity ?? true;
    return change(
      (current) => ({
        ...current,
        progress: {
          ...current.progress,
          [card.id]: review(current.progress[card.id], g),
        },
        activity: shouldCount
          ? recordActivity(current.activity, lang, date)
          : current.activity,
        history: shouldCount
          ? recordActivity(current.history, lang, date)
          : current.history,
      }),
      opts?.isLast ?? index + 1 === round?.cards.length,
      index,
    );
  }
  const pendingGrammar = grammar[lang].flatMap((lesson) =>
    lesson.exercises
      .filter((e) => state.grammar.mistakes[e.id]?.streak < masteryTarget)
      .map((exercise) => ({ lesson, exercise })),
  );
  const hard = cards.filter((c) => progress[c.id]?.reps === 0);

  function availableCards(items: Card[]) {
    return queue(
      items.filter((c) => !progress[c.id] || progress[c.id].due <= now),
      progress,
    );
  }
  function deckRound(name: string, items: Card[]) {
    const readyCards = availableCards(items);
    if (readyCards.length) start({ name, cards: readyCards });
    else if (
      confirm(
        "Bu destede zamanı gelen kart kalmadı. Erken tekrar yapmak ister misin?",
      )
    )
      start({ name, cards: queue(items, progress) });
  }
  function openDueReview() {
    if (due > 0) {
      start({
        name: "Bugünkü tekrar",
        cards: queue(
          cards.filter((c) => progress[c.id]?.due <= now),
          progress,
        ),
      });
    } else {
      go(1);
    }
  }
  function tour() {
    // Scope 10-card tour to active level (and lower/studied decks) to prevent upward level leakage.
    const scoped = scopeDecksForLevel(lang, activeLevel, decks, state, {
      includeKana: activeLevel === "Kana",
      preferActive: true,
    });
    const sourceDecks = scoped.length ? scoped : decks;
    const mixed = Array.from(
      { length: Math.max(...sourceDecks.map((d) => d.cards.length)) },
      (_, i) => sourceDecks.map((d) => d.cards[i]).filter(Boolean),
    ).flat();
    const todayCards = availableCards(mixed).slice(0, 10);
    if (todayCards.length)
      start({
        name: todayCards.length + " Kartlık Metro Turu",
        cards: todayCards,
      });
    else deckRound("Erken tekrar", queue(mixed, progress).slice(0, 10));
  }
  function startDailyPlaylist() {
    if (!dailyPlaylist?.items.length) return;
    const [first] = dailyPlaylist.items;
    open({
      ...first,
      playlist: { tempo, items: dailyPlaylist.items, index: 0 },
    });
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

  const activeNav = inPracticeHub ? practicePage : page;

  return (
    <SessionContext.Provider value={{ state, run }}>
      <AudioProvider settings={state.audio} navigate={navigate}>
        <div className={light ? "app light" : "app"}>
          {round ? (
            <Session
              key={runId}
              retry={start}
              {...{ round, state, change, rate, undoRating }}
              onAdvance={advanceStep}
              nextTitle={nextDestination?.title}
              close={() => {
                go(0);
              }}
            />
          ) : grammarRound ? (
            <GrammarSession
              key={runId}
              round={grammarRound}
              {...{ state, change }}
              guided={Boolean(run?.step || run?.playlist)}
              onAdvance={advanceStep}
              nextTitle={nextDestination?.title}
              close={() =>
                navigate(run?.step || run?.playlist ? "/" : "/grammar", true)
              }
            />
          ) : unitTestRound ? (
            <UnitTestSession
              key={runId}
              round={unitTestRound}
              {...{ state, change }}
              onAdvance={advanceStep}
              nextTitle={nextDestination?.title}
              close={() => go(0)}
            />
          ) : (
            <>
              <main>
                <header className="topbar row">
                  <div className="brand">
                    <span>
                      <TrainFront size={19} strokeWidth={2.5} />
                    </span>
                    Metro<b>Lingo</b>
                  </div>
                  <div className="topbar-controls">
                    <div className="lang-menu-wrap" ref={langMenuRef}>
                      <button
                        type="button"
                        className="topbar-pill lang-pill"
                        aria-label={`Dil: ${languages[lang]}`}
                        aria-haspopup="menu"
                        aria-expanded={langMenuOpen}
                        onClick={() => setLangMenuOpen((v) => !v)}
                      >
                        <Flag jp={jp} />
                        <span>{jp ? "JP" : "EN"}</span>
                        <ChevronDown size={14} aria-hidden />
                      </button>
                      {langMenuOpen && (
                        <div
                          className="lang-dropdown panel"
                          role="menu"
                          aria-label="Dil seçimi"
                        >
                          {(["en", "jp"] as const).map((l) => (
                            <button
                              key={l}
                              type="button"
                              role="menuitemradio"
                              aria-checked={lang === l}
                              onClick={() => {
                                setLangMenuOpen(false);
                                if (l !== lang) void change({ ...state, lang: l });
                              }}
                            >
                              <Flag jp={l === "jp"} />
                              <span>
                                {languages[l]}{" "}
                                <small>
                                  ({l === "en" ? "A1-C1" : "Kana–N1"})
                                </small>
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="topbar-icon"
                      aria-label="Sessiz Metro Modu"
                      aria-pressed={state.audio.silent}
                      title={
                        state.audio.silent
                          ? "Sessiz Metro Modu · Açık"
                          : "Sessiz Metro Modu · Kapalı"
                      }
                      onClick={() => {
                        stopSpeech();
                        void change({
                          ...state,
                          audio: {
                            ...state.audio,
                            silent: !state.audio.silent,
                          },
                        });
                      }}
                    >
                      {state.audio.silent ? (
                        <VolumeX size={19} />
                      ) : unitTestRound ? (
            <UnitTestSession
              key={runId}
              round={unitTestRound}
              {...{ state, change }}
              onAdvance={advanceStep}
              nextTitle={nextDestination?.title}
              close={() => go(0)}
            />
          ) : (
                        <Volume2 size={19} />
                      )}
                    </button>
                    <div
                      className="streak"
                      aria-label={`Günlük seri: ${streakCount} gün`}
                    >
                      <Flame fill="#ff9138" color="#ff9138" size={16} aria-hidden />
                      <span>{streakCount}</span>
                    </div>
                    <button
                      type="button"
                      className="topbar-icon"
                      aria-label="Ayarlar"
                      aria-current={page === 3 ? "page" : undefined}
                      onClick={() => go(3)}
                    >
                      <Settings size={19} />
                    </button>
                  </div>
                </header>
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
                    state={state}
                    activeLevel={activeLevel}
                    onSelectLevel={selectActiveLevel}
                    path={builtPath}
                    loadingContent={loadingActiveCurriculum}
                    error={curriculumError}
                    playlist={dailyPlaylist}
                    tempo={tempo}
                    onSelectTempo={selectTempo}
                    onStartPlaylist={startDailyPlaylist}
                    pending={pendingRun}
                    open={open}
                    resume={resume}
                    todayActivity={todayActivity}
                    learnedCount={count}
                    dueCount={due}
                    onOpenDue={openDueReview}
                  />
                ) : unitTestRound ? (
            <UnitTestSession
              key={runId}
              round={unitTestRound}
              {...{ state, change }}
              onAdvance={advanceStep}
              nextTitle={nextDestination?.title}
              close={() => go(0)}
            />
          ) : (
                  !inPracticeHub && <h1>{pages[page]}</h1>
                )}
                {page === 1 && (
                  <ReviewView
                    state={state}
                    decks={decks}
                    activeLevel={activeLevel}
                    loadingDecks={loadingDecks}
                    now={now}
                    due={due}
                    hardCount={hard.length}
                    pendingGrammarCount={pendingGrammar.length}
                    onTour={tour}
                    onReviewDue={openDueReview}
                    onReviewHard={() =>
                      start({ name: "Takıldığın kartlar", cards: hard })
                    }
                    onReviewGrammar={() =>
                      startGrammar({
                        kind: "review",
                        title: "Hatalı Soruları Tekrar Et",
                        turns: pendingGrammar,
                      })
                    }
                    onOpenDeck={deckRound}
                  />
                )}
                {page === 2 && (
                  <Stats {...{ state, library, grammar, stories, now }} />
                )}
                {inPracticeHub && waitingForRun && (
                  <p role="status">İçerik yükleniyor…</p>
                )}
                {inPracticeHub && !waitingForRun && (
                  <Practice
                    key={url + lang + state.epoch}
                    {...{
                      sounds,
                      open,
                      startGrammar,
                      run,
                      navigate,
                      path,
                      activeLevel,
                    }}
                    {...{ library, grammar, stories, state, change }}
                    writing={writingContent}
                    onAdvance={advanceStep}
                    nextTitle={nextDestination?.title}
                  />
                )}
                {page === 3 && (
                  <>
                    <AudioSettingsPanel {...{ state, change }} />
                    <section className="panel settings">
                      <h2>Görünüm</h2>
                      <button
                        aria-label={
                          light ? "Koyu temaya geç" : "Açık temaya geç"
                        }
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
                        Bu ayarlar kart arka yüzündeki ve okuma/dil bilgisi
                        ekranlarındaki okunuş etiketlerini değiştirir. Kart ön
                        yüzünde okunuşlar gizlidir; dilersen “İpucu Göster” ile
                        açabilirsin.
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
                <footer>
                  <CloudCheck size={17} />
                  {ready
                    ? "Çevrimdışı kullanıma hazır"
                    : "Çevrimdışı kullanım hazırlanıyor…"}
                </footer>
              </main>
              <nav aria-label="Ana menü">
                <div>
                  {navigation.map(([Icon, i]) => (
                    <button
                      key={i}
                      aria-current={activeNav === i ? "page" : undefined}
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
