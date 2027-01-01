import { createRoot } from "react-dom/client";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { registerSW } from "virtual:pwa-register";
import {
  TrainFront,
  Flame,
  Route,
  RotateCcw,
  User,
  ChevronDown,
  CloudCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  loadContent,
  loadEnglishLevel,
  loadJapaneseLevel,
  loadJapaneseWriting,
  loadRoleplays,
  isJapaneseLevel,
  japaneseLevels,
  type JapaneseLevel,
  type JapaneseContent,
  isLazyEnglishLevel,
  lazyEnglishLevels,
  type EnglishLevelContent,
  type LazyEnglishLevel,
  missing,
  type Lang,
  type Sound,
  type Library,
  type Card,
  type WritingLibrary,
} from "./data";
import {
  catalogCardSet,
  catalogExerciseSet,
  isCardForLang,
} from "./data/catalog";
import {
  read,
  save,
  subscribe,
  type Change,
  restore,
  type State,
} from "./db/storage";
import { day, streak, queue, review, type Grade } from "./engine/srs";
import { Path } from "./data/curriculum/Path";
import {
  buildLevelPath,
  levelIndex,
  levels,
  loadCurriculumUnits,
  nextLevelFor,
  readSavedLevel,
  saveLevel,
  type Unit,
} from "./data/curriculum/builder";
import { adaptStepForSilentMode } from "./engine/playlist";
import {
  loadReflexMistakes,
  REFLEX_MISTAKES_EVENT,
} from "./engine/reflexQueue";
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
import { Onboarding } from "./components/Onboarding";
import {
  Session,
  type RateOptions,
  type Round,
} from "./modules/flashcards/Session";
import { UnitTestSession } from "./modules/unit-test/UnitTest";
import { ReviewView } from "./modules/flashcards/ReviewView";
import { KanaLesson } from "./modules/kana-lesson/KanaLesson";
import { VocabLesson } from "./modules/vocab-lesson/VocabLesson";
import { Profile } from "./modules/profile/Profile";
import {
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
import { RoleplayLesson } from "./modules/roleplay/RoleplayLesson";
import type { RoleplayScenario } from "./modules/roleplay/model";
import { AudioProvider } from "./modules/practice/Audio";
import { Practice } from "./modules/practice/Practice";
import "./style.css";
import "./mobile.css";

const grammarPage = 4;
const readingPage = 5;
const practicePage = 6;
const navTabs = [
  { icon: Route, page: 0, label: "Yol", path: "/" },
  { icon: RotateCcw, page: 1, label: "Tekrar", path: "/decks" },
  { icon: User, page: 2, label: "Profil", path: "/profile" },
] as const;

const languages = { en: "İngilizce", jp: "Japonca" };
const base = import.meta.env.BASE_URL;

function pageFromPath(path: string) {
  if (path === cardPath || path === "/decks") return 1;
  if (path === "/profile" || path === "/stats" || path === "/settings")
    return 2;
  if (path === "/grammar") return grammarPage;
  if (path === "/reading") return readingPage;
  if (path === "/practice" || practicePaths.includes(path)) return practicePage;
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

function initialLevelFor(state: State, l: "en" | "jp"): string {
  const saved = readSavedLevel(l);
  const placement = state.placement[l];
  const unlocked = state.unlockedLevel[l] ?? placement;
  if (!placement) return saved;
  if (unlocked && levelIndex(l, saved) <= levelIndex(l, unlocked)) {
    return saved;
  }
  return unlocked ?? placement;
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
  const [state, set] = useState(initial);
  const [url, setUrl] = useState(() => location.href);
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
      en: initialLevelFor(initial, "en"),
      jp: initialLevelFor(initial, "jp"),
    }),
  );

  // Clamp activeLevel cleanly when placement / unlockedLevel updates (e.g., backup restore)
  useEffect(() => {
    setActiveLevels((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const l of ["en", "jp"] as const) {
        const placement = state.placement[l];
        const unlocked = state.unlockedLevel[l] ?? placement;
        if (placement && unlocked) {
          if (levelIndex(l, next[l]) > levelIndex(l, unlocked)) {
            next[l] = unlocked;
            saveLevel(l, unlocked);
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [state.placement, state.unlockedLevel]);

  const activeLevel = activeLevels[state.lang];
  const selectActiveLevel = useCallback(
    (level: string) => {
      saveLevel(state.lang, level);
      setActiveLevels((prev) => ({ ...prev, [state.lang]: level }));
    },
    [state.lang],
  );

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
  const [roleplaysLoaded, setRoleplaysLoaded] = useState<
    Partial<Record<Lang, RoleplayScenario[]>>
  >({});
  const requestRoleplays = useCallback((targetLang: Lang) => {
    void loadRoleplays(targetLang).then((items) =>
      setRoleplaysLoaded((current) =>
        current[targetLang] ? current : { ...current, [targetLang]: items },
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
    ([1, grammarPage, readingPage].includes(page) ||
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
    ((path === "/roleplay" || Boolean(run?.roleplayId)) &&
      !roleplaysLoaded[state.lang]) ||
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
    else if (
      page === 0 &&
      state.lang === "en" &&
      state.placement.en &&
      isLazyEnglishLevel(activeLevel)
    )
      requestEnglishLevel(activeLevel);
    else if (
      (page === 2 && path !== "/settings" && state.lang === "en") ||
      (state.lang === "en" && !run?.step && page !== 0 && page !== 2)
    )
      lazyEnglishLevels.forEach(requestEnglishLevel);
  }, [
    page,
    path,
    state.lang,
    state.placement.en,
    run?.step,
    runLevel,
    activeLevel,
    requestEnglishLevel,
  ]);

  useEffect(() => {
    if (state.lang === "jp" && run?.story && !runLevel)
      requestJapaneseLevel("N5");
    if (isJapaneseLevel(runLevel)) requestJapaneseLevel(runLevel);
    if (
      page === 0 &&
      state.lang === "jp" &&
      state.placement.jp &&
      isJapaneseLevel(activeLevel)
    )
      requestJapaneseLevel(activeLevel);
    if (japaneseLibraryPage && path !== "/settings")
      japaneseLevels.forEach(requestJapaneseLevel);
  }, [
    state.lang,
    state.placement.jp,
    page,
    path,
    run?.story,
    runLevel,
    activeLevel,
    japaneseLibraryPage,
    requestJapaneseLevel,
  ]);

  const needsRoleplayForLevel =
    (state.lang === "en" && isLazyEnglishLevel(curriculumLevel)) ||
    (state.lang === "jp" && isJapaneseLevel(curriculumLevel));

  useEffect(() => {
    if (
      (page === 0 && needsRoleplayForLevel) ||
      (Boolean(run?.step) && needsRoleplayForLevel) ||
      path === "/roleplay" ||
      Boolean(run?.roleplayId) ||
      page === 1
    ) {
      requestRoleplays(state.lang);
    }
  }, [
    state.lang,
    page,
    path,
    run?.step,
    run?.roleplayId,
    needsRoleplayForLevel,
    requestRoleplays,
  ]);

  const [loadedUnits, setLoadedUnits] = useState<{
    level: string;
    units: Unit[];
  }>();
  const [curriculumError, setCurriculumError] = useState(false);
  const needCurriculum =
    (page === 0 && Boolean(state.placement[state.lang])) || Boolean(run?.step);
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

  const round = run?.round;
  const kanaLessonId = run?.kanaLessonId;
  const vocabLesson = run?.vocabLesson;
  const grammarRound = run?.grammar;
  const unitTestRound = run?.unitTest;

  function sync(s: State) {
    set((old) => (s.revision > old.revision ? s : old));
  }
  useEffect(() => subscribe(() => void read().then(sync)), []);
  useEffect(() => {
    if (state.audio.silent) stopSpeech();
  }, [state.audio.silent]);
  useEffect(() => stopSpeech(), [state.lang, state.epoch]);

  const [ready, offline] = useState(false);
  const [now, time] = useState(Date.now);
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
    if (location.hash === "#audio") {
      requestAnimationFrame(() =>
        document.getElementById("audio")?.scrollIntoView(),
      );
      return;
    }
    if (page !== 0) window.scrollTo(0, 0);
    if (!run && page === readingPage && window.history.state?.story) {
      const id = window.history.state.story;
      const focusTile = () =>
        document
          .getElementById("story-" + id)
          ?.scrollIntoView({ block: "center" });
      requestAnimationFrame(focusTile);
    }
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

  const { lang, progress, light } = state;
  const jp = lang === "jp";
  const personal = readingDeck(state.reading, lang);
  const decks = personal.cards.length
    ? [...library[lang], personal]
    : library[lang];
  const cards = decks.flatMap((d) => d.cards);

  const loadingDecks = jp
    ? waitingForJapanese
    : lazyEnglishLevels.some((l) => !englishLevelsLoaded[l]);
  const streakCount = streak(totalActivity(state.activity));
  const due = cards.filter((c) => progress[c.id]?.due <= now).length;

  const loadingActiveCurriculum =
    (isLazyEnglishLevel(curriculumLevel) &&
      !englishLevelsLoaded[curriculumLevel]) ||
    (isJapaneseLevel(curriculumLevel) && !japaneseLevelsLoaded[curriculumLevel]) ||
    (needsRoleplayForLevel && !roleplaysLoaded[lang]);

  const activeKanji = isJapaneseLevel(curriculumLevel)
    ? japaneseLevelsLoaded[curriculumLevel]?.kanji ?? []
    : [];

  const roleplays = roleplaysLoaded[lang] ?? [];
  const roleplayScenario = run?.roleplayId
    ? roleplays.find((item) => item.id === run.roleplayId)
    : undefined;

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
      roleplays,
      sounds,
      kanji: activeKanji,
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
    roleplays,
    sounds,
    activeKanji,
    legacyN5,
  ]);

  const lastRun = loadRun(state, null);
  const pendingRun =
    lastRun &&
    !lastRun.done &&
    (!lastRun.step || lastRun.step.startsWith(`${lang}/${activeLevel}/`)) &&
    (!lastRun.story || stories[lang].some((s) => s.id === lastRun.story))
      ? lastRun
      : undefined;

  function openPathStep(step: Destination) {
    const unit = builtPath.find((u) =>
      u.steps.some((s) => s.step === step.step),
    );
    const adapted = adaptStepForSilentMode(
      step,
      unit,
      state,
      library,
      stories,
      6,
    );
    open(adapted);
  }

  // Resolve next step after completing a linear path node (or advance to next unlocked level)
  const { advanceStep, nextTitle } = useMemo<{
    advanceStep?: () => void;
    nextTitle?: string;
  }>(() => {
    if (!run?.step || !builtPath.length) return {};
    const allSteps = builtPath.flatMap((u) => u.steps);
    const currentIdx = allSteps.findIndex((s) => s.step === run.step);
    if (currentIdx >= 0 && currentIdx + 1 < allSteps.length) {
      const rawNext = allSteps[currentIdx + 1];
      const unit = builtPath.find((u) =>
        u.steps.some((s) => s.step === rawNext.step),
      );
      const adapted = adaptStepForSilentMode(
        rawNext,
        unit,
        state,
        library,
        stories,
        6,
      );
      return {
        nextTitle: adapted.title,
        advanceStep: () => open(adapted),
      };
    }
    if (currentIdx === allSteps.length - 1) {
      const nextLvl = nextLevelFor(lang, curriculumLevel);
      if (nextLvl) {
        return {
          nextTitle: `${nextLvl} Seviyesine Geç`,
          advanceStep: () => {
            selectActiveLevel(nextLvl);
            go(0);
          },
        };
      }
    }
    return {};
  }, [run, builtPath, state, library, stories, lang, curriculumLevel, selectActiveLevel]);

  const change: Change = async (update, finish = false, turn) => {
    try {
      const next = await save(
        state,
        (current) => {
          let result = current;
          if (typeof update === "function") result = update(current);
          else {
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
          if (finish && run?.step) {
            result = {
              ...result,
              completed: { ...result.completed, [run.step]: true },
            };
            // Automatically unlock the next level when all steps in the current level are completed
            const allSteps = builtPath.flatMap((u) => u.steps);
            if (
              allSteps.length > 0 &&
              allSteps.every((s) => result.completed[s.step!])
            ) {
              const nextLvl = nextLevelFor(current.lang, curriculumLevel);
              if (nextLvl) {
                const currentUnlocked =
                  result.unlockedLevel[current.lang] ??
                  result.placement[current.lang] ??
                  levels[current.lang][0];
                if (
                  levelIndex(current.lang, nextLvl) >
                  levelIndex(current.lang, currentUnlocked)
                ) {
                  result = {
                    ...result,
                    unlockedLevel: {
                      ...result.unlockedLevel,
                      [current.lang]: nextLvl,
                    },
                  };
                }
              }
            }
          }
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
        if (run) go(0);
        else if (
          next.lang === "en" &&
          (path === "/kana" || path === "/writing")
        )
          navigate("/decks", true);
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

  async function handleSelectPlacement(chosenLevel: string) {
    const saved = await change((current) => ({
      ...current,
      placement: { ...current.placement, [current.lang]: chosenLevel },
      unlockedLevel: { ...current.unlockedLevel, [current.lang]: chosenLevel },
    }));
    if (saved) {
      selectActiveLevel(chosenLevel);
    }
  }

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
  const [reflexMistakes, setReflexMistakes] = useState(() =>
    loadReflexMistakes(lang),
  );
  useEffect(() => {
    const syncMistakes = () => setReflexMistakes(loadReflexMistakes(lang));
    syncMistakes();
    window.addEventListener(REFLEX_MISTAKES_EVENT, syncMistakes);
    return () =>
      window.removeEventListener(REFLEX_MISTAKES_EVENT, syncMistakes);
  }, [lang, url, state.revision]);
  const retryChars = jp
    ? Object.values(state.writing).filter((r) => !r.mastered).length
    : 0;
  // Compute badge counts from persisted state + compile-time catalog so due reviews
  // from unloaded lazy levels never disappear on Yol or Profil.
  const savedVocab = state.reading.vocabulary[lang];
  const langProgressEntries = Object.entries(progress).filter(
    ([id]) =>
      Boolean(savedVocab[id]) ||
      (catalogCardSet.has(id) && isCardForLang(id, lang)),
  );
  const persistedDueCount = langProgressEntries.filter(
    ([, schedule]) => schedule.due <= now,
  ).length;
  const persistedHardNotDueCount = langProgressEntries.filter(
    ([, schedule]) => schedule.reps === 0 && !(schedule.due <= now),
  ).length;
  const grammarLangPrefix = `${lang}/`;
  const persistedPendingGrammarCount = Object.entries(
    state.grammar.mistakes,
  ).filter(
    ([id, entry]) =>
      id.startsWith(grammarLangPrefix) &&
      catalogExerciseSet.has(id) &&
      entry.streak < masteryTarget,
  ).length;
  const tekrarBadgeCount =
    persistedDueCount +
    persistedHardNotDueCount +
    persistedPendingGrammarCount +
    reflexMistakes.length +
    retryChars;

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
        name: "Zamanı gelen tekrarlar",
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

  async function upload(file: File) {
    try {
      const s = await restore(file);
      if (
        confirm(
          "Mevcut ilerlemen ve ayarların bu yedekle değiştirilecek. Devam edilsin mi?",
        )
      ) {
        const saved = await save(state, () => s, true);
        sync(saved);
        // Sync local active level pointers with restored placement
        setActiveLevels({
          en: initialLevelFor(saved, "en"),
          jp: initialLevelFor(saved, "jp"),
        });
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

  const activeNav = inPracticeHub ? (run?.step ? 0 : 1) : page;
  const needsOnboarding = page === 0 && !state.placement[lang];

  return (
    <SessionContext.Provider value={{ state, run }}>
      <AudioProvider settings={state.audio} navigate={navigate}>
        <div className={light ? "app light" : "app"}>
          {kanaLessonId ? (
            <KanaLesson
              key={runId}
              lessonId={kanaLessonId}
              {...{ state, change }}
              onAdvance={advanceStep}
              nextTitle={nextTitle}
              close={() => go(0)}
            />
          ) : vocabLesson ? (
            <VocabLesson
              key={runId}
              payload={vocabLesson}
              fallbackCards={cards}
              {...{ state, change }}
              onAdvance={advanceStep}
              nextTitle={nextTitle}
              close={() => go(0)}
            />
          ) : round ? (
            <Session
              key={runId}
              retry={start}
              {...{ round, state, change, rate, undoRating }}
              onAdvance={advanceStep}
              nextTitle={nextTitle}
              close={() => go(run?.step ? 0 : 1)}
            />
          ) : grammarRound ? (
            <GrammarSession
              key={runId}
              round={grammarRound}
              {...{ state, change }}
              guided={Boolean(run?.step)}
              onAdvance={advanceStep}
              nextTitle={nextTitle}
              close={() => navigate(run?.step ? "/" : "/grammar", true)}
            />
          ) : run?.roleplayId && !roleplayScenario ? (
            <section className="session items-center justify-center text-center">
              <p role="status">Rol yapma diyaloğu yükleniyor…</p>
            </section>
          ) : roleplayScenario ? (
            <RoleplayLesson
              key={runId}
              scenario={roleplayScenario}
              {...{ state, change }}
              guided={Boolean(run?.step)}
              onAdvance={advanceStep}
              nextTitle={nextTitle}
              close={() => navigate(run?.step ? "/" : "/roleplay", true)}
            />
          ) : unitTestRound ? (
            <UnitTestSession
              key={runId}
              round={unitTestRound}
              {...{ state, change }}
              onAdvance={advanceStep}
              nextTitle={nextTitle}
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
                                if (l !== lang)
                                  void change({ ...state, lang: l });
                              }}
                            >
                              <Flag jp={l === "jp"} />
                              <span>
                                {languages[l]}{" "}
                                <small>
                                  ({l === "en" ? "A1–C1" : "Kana–N1"})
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
                      ) : (
                        <Volume2 size={19} />
                      )}
                    </button>
                    <div
                      className="streak"
                      aria-label={`Günlük seri: ${streakCount} gün`}
                    >
                      <Flame
                        fill="#ff9138"
                        color="#ff9138"
                        size={16}
                        aria-hidden
                      />
                      <span>{streakCount}</span>
                    </div>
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

                {page === 0 && needsOnboarding && (
                  <Onboarding
                    lang={lang}
                    onSelect={(lvl) => void handleSelectPlacement(lvl)}
                  />
                )}

                {page === 0 && !needsOnboarding && (
                  <Path
                    key={lang + activeLevel}
                    state={state}
                    activeLevel={activeLevel}
                    onSelectLevel={selectActiveLevel}
                    path={builtPath}
                    loadingContent={loadingActiveCurriculum}
                    error={curriculumError}
                    pending={pendingRun}
                    open={openPathStep}
                    resume={resume}
                  />
                )}

                {page === 1 && (
                  <>
                    <h1 className="page-title">Tekrar</h1>
                    <ReviewView
                      state={state}
                      decks={decks}
                      activeLevel={activeLevel}
                      loadingDecks={loadingDecks}
                      now={now}
                      due={due}
                      hardCount={hard.length}
                      pendingGrammarCount={pendingGrammar.length}
                      reflexMistakesCount={reflexMistakes.length}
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
                      onReviewReflex={() =>
                        open({
                          title: "Hatalı Refleks Soruları",
                          path: "/reflex",
                          reflexQuestions: reflexMistakes,
                        })
                      }
                      onOpenDeck={deckRound}
                      onOpenTool={(tool) => {
                        if (tool === "/writing")
                          open({ title: "Çizim", path: tool });
                        else navigate(tool);
                      }}
                    />
                  </>
                )}

                {page === 2 && (
                  <>
                    <h1 className="page-title">Profil</h1>
                    <Profile
                      state={state}
                      change={change}
                      library={library}
                      grammar={grammar}
                      stories={stories}
                      now={now}
                      activeLevel={activeLevel}
                      onSelectLevel={(lvl) => {
                        selectActiveLevel(lvl);
                        go(0);
                      }}
                      onChangePlacement={(lvl) => {
                        void handleSelectPlacement(lvl).then(() => go(0));
                      }}
                      onUpload={(file) => void upload(file)}
                    />
                  </>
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
                    roleplays={roleplays}
                    onAdvance={advanceStep}
                    nextTitle={nextTitle}
                  />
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
                  {navTabs.map(({ icon: Icon, page: tabPage, label, path: tabPath }) => (
                    <button
                      key={tabPage}
                      aria-current={activeNav === tabPage ? "page" : undefined}
                      title={
                        tabPage === 1 && tekrarBadgeCount > 0
                          ? `Tekrar (${tekrarBadgeCount} bekliyor)`
                          : undefined
                      }
                      onClick={() => navigate(tabPath)}
                    >
                      <span className="nav-icon-wrap">
                        <Icon size={23} />
                        {tabPage === 1 && tekrarBadgeCount > 0 && (
                          <span
                            className="nav-badge"
                            data-count={tekrarBadgeCount}
                            aria-hidden="true"
                          >
                            {tekrarBadgeCount > 99 ? "99+" : tekrarBadgeCount}
                          </span>
                        )}
                      </span>
                      {label}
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
