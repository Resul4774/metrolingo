import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Languages,
  Lock,
  MessagesSquare,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { Canvas3D } from "../../components/Canvas3D";
import { VoiceMirror } from "../../components/VoiceMirror";
import { levelIndex, levels } from "../../data/curriculum/builder";
import type { Change, State } from "../../db/storage";
import { recordActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { useDraft, type Destination } from "../../engine/session";
import { playSfx } from "../../engine/sfx";
import { day } from "../../engine/srs";
import {
  calcAccuracy,
  isPassed,
  LESSON_PASS_PCT,
} from "../../engine/thresholds";
import { stopSpeech } from "../../engine/tts";
import { Options } from "../flashcards/Session";
import { ListenButton, SilentToggle } from "../practice/Audio";
import {
  roleplayStepId,
  type RoleplayChoice,
  type RoleplayLine,
  type RoleplayScenario,
  type RoleplayTone,
} from "./model";

type ChatMessage = {
  id: string;
  sender: "npc" | "user";
  label: string;
  avatar: string;
  line: RoleplayLine;
  tone?: RoleplayTone;
  registerTagTr?: string;
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function shuffleChoices(
  choices: RoleplayChoice[],
  seedText: string,
): RoleplayChoice[] {
  const arr = [...choices];
  let seed = hashSeed(seedText);
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function toneMark(tone: RoleplayTone): "correct" | "retry" | "incorrect" {
  if (tone === "natural") return "correct";
  if (tone === "awkward") return "retry";
  return "incorrect";
}

function BubbleText({
  line,
  jp,
  state,
}: {
  line: RoleplayLine;
  jp: boolean;
  state: State;
}) {
  return (
    <div className="roleplay-bubble-text">
      {jp &&
        state.furigana &&
        line.furigana &&
        line.furigana !== line.text && (
          <small className="roleplay-furigana" lang="ja">
            {line.furigana}
          </small>
        )}
      <p lang={jp ? "ja" : "en"}>{line.text}</p>
      {jp && state.romaji && line.romaji && (
        <small className="roleplay-romaji" lang="ja-Latn">
          {line.romaji}
        </small>
      )}
    </div>
  );
}

export function RoleplayLesson({
  scenario,
  state,
  change,
  close,
  onAdvance,
  nextTitle,
  guided = false,
}: {
  scenario: RoleplayScenario;
  state: State;
  change: Change;
  close: () => void;
  onAdvance?: () => void;
  nextTitle?: string;
  guided?: boolean;
}) {
  const jp = state.lang === "jp";
  const initialTurn = useMemo(
    () =>
      scenario.turns.find((t) => t.id === scenario.startTurnId) ??
      scenario.turns[0],
    [scenario],
  );

  const makeInitialMessages = (): ChatMessage[] =>
    initialTurn
      ? [
          {
            id: `npc-${initialTurn.id}-init`,
            sender: "npc",
            label: scenario.npcName,
            avatar: scenario.npcAvatar,
            line: initialTurn.npcLine,
          },
        ]
      : [];

  const [currentTurnId, setCurrentTurnId] = useDraft<string>(
    "rp-turn-id",
    initialTurn?.id ?? "",
  );
  const [messages, setMessages] = useDraft<ChatMessage[]>(
    "rp-messages",
    makeInitialMessages,
  );
  const [triedIds, setTriedIds] = useDraft<string[]>("rp-tried", []);
  const [turnResolved, setTurnResolved] = useDraft("rp-resolved", false);
  const [lastChoice, setLastChoice] = useDraft<RoleplayChoice | null>(
    "rp-last-choice",
    null,
  );
  const [firstTryNatural, setFirstTryNatural] = useDraft(
    "rp-first-natural",
    0,
  );
  const [turnIndex, setTurnIndex] = useDraft("rp-turn-index", 0);
  const [attempt, setAttempt] = useDraft("rp-attempt", 0);
  const [finished, setFinished] = useDraft("rp-finished", false);
  const [openTranslations, setOpenTranslations] = useState<
    Record<string, boolean>
  >({});
  const [saving, setSaving] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const currentTurn = useMemo(
    () =>
      scenario.turns.find((t) => t.id === currentTurnId) ?? scenario.turns[0],
    [scenario, currentTurnId],
  );

  const shuffledChoices = useMemo(
    () =>
      currentTurn
        ? shuffleChoices(
            currentTurn.choices,
            `${scenario.id}:${currentTurn.id}`,
          )
        : [],
    [scenario.id, currentTurn],
  );

  useEffect(() => {
    return () => stopSpeech();
  }, [currentTurnId, finished]);

  useEffect(() => {
    if (messages.length <= 1) return;
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, lastChoice?.id]);

  function resetScenario() {
    stopSpeech();
    setCurrentTurnId(initialTurn?.id ?? "");
    setMessages(makeInitialMessages());
    setTriedIds([]);
    setTurnResolved(false);
    setLastChoice(null);
    setFirstTryNatural(0);
    setTurnIndex(0);
    setOpenTranslations({});
    setFinished(false);
    setAttempt(attempt + 1);
  }

  function toggleTranslation(id: string) {
    setOpenTranslations((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function pickChoice(choice: RoleplayChoice) {
    if (turnResolved || saving || triedIds.includes(choice.id)) return;
    stopSpeech();

    const isFirstAttempt = triedIds.length === 0;
    const isNatural = choice.tone === "natural";
    const feedback = toneMark(choice.tone);

    triggerHaptic(isNatural ? "correct" : "incorrect", state.haptics);
    playSfx(isNatural ? "correct" : "incorrect", {
      enabled: state.sfx,
      silent: state.audio.silent,
    });

    if (isFirstAttempt) {
      setSaving(true);
      const todayKey = day();
      const ok = await change(
        (current) => ({
          ...current,
          activity: recordActivity(current.activity, state.lang, todayKey),
          history: recordActivity(current.history, state.lang, todayKey),
        }),
        false,
        attempt * 1000 + turnIndex,
      );
      setSaving(false);
      if (!ok) return;
    }

    const userMsg: ChatMessage = {
      id: `user-${currentTurn.id}-${choice.id}-${messages.length}`,
      sender: "user",
      label: "Sen",
      avatar: "🧑",
      line: {
        text: choice.text,
        furigana: choice.furigana,
        romaji: choice.romaji,
        translationTr: choice.translationTr,
      },
      tone: choice.tone,
      registerTagTr: choice.registerTagTr,
    };
    const npcMsg: ChatMessage = {
      id: `npc-react-${currentTurn.id}-${choice.id}-${messages.length + 1}`,
      sender: "npc",
      label: scenario.npcName,
      avatar: scenario.npcAvatar,
      line: choice.npcReaction,
    };

    setMessages([...messages, userMsg, npcMsg]);
    setTriedIds([...triedIds, choice.id]);
    setLastChoice(choice);
    if (isFirstAttempt && isNatural) {
      setFirstTryNatural(firstTryNatural + 1);
    }
    if (feedback === "correct") {
      setTurnResolved(true);
    }
  }

  async function goNextTurn() {
    if (!turnResolved || !lastChoice || saving) return;
    stopSpeech();

    const nextId = lastChoice.nextTurnId;
    if (nextId === null) {
      const total = scenario.turns.length;
      const passed = isPassed(firstTryNatural, total, LESSON_PASS_PCT);
      setSaving(true);
      const todayKey = day();
      const ok = await change(
        (current) => ({
          ...current,
          activity: recordActivity(current.activity, state.lang, todayKey),
        }),
        passed,
        attempt * 1000 + 999,
      );
      setSaving(false);
      if (!ok) return;
      setFinished(true);
      return;
    }

    const nextTurn = scenario.turns.find((t) => t.id === nextId);
    if (!nextTurn) {
      setFinished(true);
      return;
    }

    setMessages([
      ...messages,
      {
        id: `npc-${nextTurn.id}-${messages.length}`,
        sender: "npc",
        label: scenario.npcName,
        avatar: scenario.npcAvatar,
        line: nextTurn.npcLine,
      },
    ]);
    setCurrentTurnId(nextTurn.id);
    setTurnIndex(turnIndex + 1);
    setTriedIds([]);
    setTurnResolved(false);
    setLastChoice(null);
  }

  if (finished) {
    const total = scenario.turns.length;
    const accuracy = calcAccuracy(firstTryNatural, total);
    const passed = isPassed(firstTryNatural, total, LESSON_PASS_PCT);

    if (!passed) {
      return (
        <section className="session items-center justify-center text-center retry-threshold-screen">
          <RotateCcw size={64} color="var(--retry)" />
          <h1>Neredeyse oldu! Bir tur daha prova yapalım</h1>
          <p>
            İlk denemede {firstTryNatural} / {total} doğal yanıt (%{accuracy}).
            {guided
              ? ` Sıradaki adımı açmak için en az %${LESSON_PASS_PCT} gerekiyor.`
              : ` Hedefimiz en az %${LESSON_PASS_PCT} doğal yanıt.`}
          </p>
          <button className="primary" onClick={resetScenario}>
            Diyaloğu Tekrar Dene <RotateCcw size={18} />
          </button>
          <button className="audio-button" onClick={close}>
            {guided ? "Yola Dön" : "Diyaloglara Dön"}
          </button>
        </section>
      );
    }

    return (
      <section className="session items-center justify-center text-center roleplay-done">
        <Canvas3D burst />
        <CheckCircle2 size={68} color="var(--ok)" />
        <h1>Diyalog tamamlandı!</h1>
        <p>
          {scenario.npcName} ile sohbeti doğal ve kibar tamamladın: ilk
          denemede {firstTryNatural} / {total} (%{accuracy}).
        </p>
        <div className="panel roleplay-closing-card">
          <small>
            {scenario.npcAvatar} {scenario.npcName}
          </small>
          <BubbleText line={scenario.closingLine} jp={jp} state={state} />
          <p className="roleplay-closing-tr">
            {scenario.closingLine.translationTr}
          </p>
          <div className="grammar-listen-row">
            <ListenButton
              text={scenario.closingLine.text}
              lang={state.lang}
              label="Dinle"
            />
          </div>
        </div>
        {nextTitle && (
          <p className="next-step-hint">Kilidi açılan adım: {nextTitle}</p>
        )}
        {onAdvance ? (
          <>
            <button className="primary" onClick={onAdvance}>
              Sıradaki Adıma Geç <ArrowRight size={20} />
            </button>
            <button className="audio-button" onClick={close}>
              Yola Dön
            </button>
          </>
        ) : (
          <button className="primary" onClick={close}>
            {guided ? "Yola Dön" : "Diyaloglara Dön"} <ArrowRight size={20} />
          </button>
        )}
      </section>
    );
  }

  const totalTurns = scenario.turns.length;
  const progressValue = turnIndex + Number(turnResolved);
  const lastFeedback = lastChoice ? toneMark(lastChoice.tone) : undefined;

  return (
    <section className="session study roleplay-session">
      <div className="row grammar-session-bar">
        <button
          type="button"
          className="square"
          aria-label={guided ? "Yola dön" : "Diyaloglara dön"}
          disabled={saving}
          onClick={close}
        >
          <X />
        </button>
        <strong>{scenario.titleTr}</strong>
        <span>
          {Math.min(turnIndex + 1, totalTurns)} / {totalTurns}
        </span>
      </div>
      <SilentToggle {...{ state, change }} />
      {jp && <Options state={state} change={change} />}
      <progress
        aria-label="Rol yapma ilerlemesi"
        value={progressValue}
        max={totalTurns}
      />

      <div className="study-content roleplay-scroll">
        <header className="panel roleplay-intro">
          <div className="roleplay-intro-head">
            <span className="roleplay-avatar" aria-hidden="true">
              {scenario.npcAvatar}
            </span>
            <div>
              <strong>
                {scenario.npcName}{" "}
                <small>· {scenario.npcRoleTr}</small>
              </strong>
              <p>{scenario.settingTr}</p>
            </div>
          </div>
          {scenario.politenessNoteTr && (
            <p className="roleplay-politeness">
              <Sparkles size={14} aria-hidden />
              <span>{scenario.politenessNoteTr}</span>
            </p>
          )}
        </header>

        <div
          className="roleplay-chat"
          role="log"
          aria-label="Diyalog geçmişi"
          aria-live="polite"
        >
          {messages.map((msg) => {
            const trOpen = Boolean(openTranslations[msg.id]);
            return (
              <article
                key={msg.id}
                className="roleplay-bubble"
                data-sender={msg.sender}
                data-tone={msg.tone}
              >
                <div className="roleplay-bubble-meta">
                  <span aria-hidden="true">{msg.avatar}</span>
                  <strong>{msg.label}</strong>
                  {msg.registerTagTr && (
                    <span
                      className="roleplay-register-tag"
                      data-mark={msg.tone ? toneMark(msg.tone) : undefined}
                    >
                      {msg.registerTagTr}
                    </span>
                  )}
                </div>
                <BubbleText line={msg.line} jp={jp} state={state} />
                {trOpen && (
                  <p className="roleplay-translation">
                    {msg.line.translationTr}
                  </p>
                )}
                <div className="roleplay-bubble-actions">
                  <ListenButton
                    text={msg.line.text}
                    lang={state.lang}
                    label="Dinle"
                    description={`${msg.label} repliğini dinle`}
                  />
                  <button
                    type="button"
                    className="roleplay-tr-toggle"
                    aria-expanded={trOpen}
                    onClick={() => toggleTranslation(msg.id)}
                  >
                    <Languages size={14} aria-hidden />
                    {trOpen ? "Gizle" : "Çeviri"}
                  </button>
                </div>
              </article>
            );
          })}
          <div ref={chatEndRef} />
        </div>

        {lastChoice && (
          <div
            role="status"
            className="feedback-banner roleplay-coach"
            data-mark={lastFeedback}
          >
            <span className="feedback-banner-head">
              <span className="feedback-icon" aria-hidden="true">
                {lastFeedback === "correct"
                  ? "✓"
                  : lastFeedback === "retry"
                    ? "!"
                    : "✕"}
              </span>
              <strong>{lastChoice.registerTagTr}</strong>
            </span>
            <p>{lastChoice.coachTr}</p>
            {lastChoice.tone === "natural" && (
              <VoiceMirror
                text={lastChoice.text}
                lang={state.lang}
                collapsible
                toggleLabel="Sesli Söyle"
                haptics={state.haptics}
                sfx={state.sfx}
              />
            )}
          </div>
        )}

        {currentTurn && !turnResolved && (
          <section
            className="roleplay-turn-box"
            aria-label="Senin yanıt seçeneklerin"
          >
            <p className="roleplay-prompt">{currentTurn.promptTr}</p>
            <div className="roleplay-choices">
              {shuffledChoices.map((choice) => {
                const tried = triedIds.includes(choice.id);
                const mark = tried ? toneMark(choice.tone) : undefined;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    className="roleplay-choice"
                    disabled={tried || saving}
                    data-mark={mark}
                    onClick={() => void pickChoice(choice)}
                  >
                    <div className="roleplay-choice-text">
                      {jp &&
                        state.furigana &&
                        choice.furigana &&
                        choice.furigana !== choice.text && (
                          <small className="roleplay-furigana" lang="ja">
                            {choice.furigana}
                          </small>
                        )}
                      <span lang={jp ? "ja" : "en"}>{choice.text}</span>
                      {jp && state.romaji && choice.romaji && (
                        <small className="roleplay-romaji" lang="ja-Latn">
                          {choice.romaji}
                        </small>
                      )}
                    </div>
                    {mark && (
                      <span className="feedback-badge" aria-hidden="true">
                        {mark === "correct"
                          ? "✓"
                          : mark === "retry"
                            ? "!"
                            : "✕"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      <div className="dock grammar-dock">
        {turnResolved && lastChoice && (
          <button
            type="button"
            className="primary"
            disabled={saving}
            onClick={() => void goNextTurn()}
          >
            {lastChoice.nextTurnId === null
              ? "Diyaloğu Tamamla"
              : "Sıradaki Tur"}{" "}
            <ArrowRight size={20} />
          </button>
        )}
      </div>
    </section>
  );
}

export function RoleplayHub({
  scenarios,
  state,
  open,
  navigate,
}: {
  scenarios: RoleplayScenario[];
  state: State;
  open: (d: Destination) => void;
  navigate: (path: string) => void;
}) {
  const { lang, completed } = state;
  const placement = state.placement[lang] ?? levels[lang][0];
  const placementIdx = levelIndex(lang, placement);
  const items = scenarios.filter((s) => s.lang === lang);

  return (
    <section className="panel practice-panel roleplay-hub">
      <div className="row">
        <h2>
          <MessagesSquare size={20} aria-hidden /> Gerçek Hayat Rol Yapma
        </h2>
        <small>{items.length} sahne</small>
      </div>
      <p className="roleplay-hub-subtitle">
        {lang === "jp"
          ? "Yol’da açtığın N5–N1 sahnelerini yeniden oyna. Günlük kibarlığı (丁寧語) ve iş yerindeki saygı dilini (敬語) farklı tepkilerle dene."
          : "Yol'da açtığın A1–C1 diyaloglarını dallanan tepkiler ve isteğe bağlı sesli tekrar ile yeniden prova et."}
      </p>

      {!items.length ? (
        <p role="status">Rol yapma sahneleri yükleniyor…</p>
      ) : (
        <div className="roleplay-hub-list">
          {items.map((s) => {
            const stepKey = roleplayStepId(s);
            const isDone = Boolean(completed[stepKey]);
            const listenKey = `${s.lang}/${s.level}/${s.unitIndex}/listen`;
            const unlocked =
              isDone ||
              levelIndex(lang, s.level) < placementIdx ||
              Boolean(completed[listenKey]);

            return (
              <article
                key={s.id}
                className="panel roleplay-hub-card"
                data-unlocked={unlocked ? "true" : "false"}
              >
                <div className="roleplay-hub-head">
                  <span className="roleplay-avatar" aria-hidden="true">
                    {s.npcAvatar}
                  </span>
                  <div className="roleplay-hub-meta">
                    <div className="row">
                      <span className="unit-kicker">
                        {s.level} · ÜNİTE {s.unitIndex + 1}
                      </span>
                      {isDone ? (
                        <span className="roleplay-status-pill" data-state="done">
                          <Check size={13} aria-hidden /> Tamamlandı
                        </span>
                      ) : unlocked ? (
                        <span className="roleplay-status-pill" data-state="open">
                          Açık
                        </span>
                      ) : (
                        <span className="roleplay-status-pill" data-state="locked">
                          <Lock size={12} aria-hidden /> Kilitli
                        </span>
                      )}
                    </div>
                    <h3>{s.titleTr}</h3>
                    <small>{s.subtitleTr}</small>
                  </div>
                </div>
                <p className="roleplay-hub-setting">{s.settingTr}</p>
                {unlocked ? (
                  <button
                    type="button"
                    className={isDone ? "audio-button" : "primary"}
                    onClick={() =>
                      open({
                        title: `Rol Yapma · ${s.titleTr}`,
                        path: "/roleplay",
                        roleplayId: s.id,
                      })
                    }
                  >
                    {isDone ? "Tekrar Oyna" : "Başla"} <ArrowRight size={17} />
                  </button>
                ) : (
                  <small className="roleplay-locked-note">
                    Yol’da {s.level} · Ünite {s.unitIndex + 1} adımına ulaşınca
                    açılır.
                  </small>
                )}
              </article>
            );
          })}
        </div>
      )}

      <button
        type="button"
        className="audio-button"
        onClick={() => navigate("/")}
      >
        Yola Git <ArrowRight size={16} />
      </button>
    </section>
  );
}
