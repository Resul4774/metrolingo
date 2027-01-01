import { ArrowLeft } from "lucide-react";
import type { Library, WritingLibrary, Sound } from "../../data";
import type { State, Change } from "../../db/storage";
import type { Run, Destination } from "../../engine/session";
import { GrammarList, type GrammarRound } from "../grammar/Grammar";
import type { GrammarLibrary } from "../grammar/model";
import { Reading } from "../reading/Reading";
import type { StoryLibrary } from "../reading/model";
import { RoleplayHub } from "../roleplay/RoleplayLesson";
import type { RoleplayScenario } from "../roleplay/model";
import { DrawingBoard } from "./DrawingBoard";
import { Listening } from "./Listening";
import { Kana } from "./Kana";
import { Reflex } from "./Reflex";
import { Shadowing } from "./Shadowing";
import "./practice.css";

export function Practice({
  library,
  grammar,
  stories,
  writing,
  roleplays,
  state,
  change,
  sounds,
  open,
  startGrammar,
  run,
  navigate,
  path,
  activeLevel,
  onAdvance,
  nextTitle,
}: {
  library: Library;
  grammar: GrammarLibrary;
  stories: StoryLibrary;
  writing: WritingLibrary;
  roleplays: RoleplayScenario[];
  state: State;
  change: Change;
  sounds: Sound[];
  open: (d: Destination) => void;
  startGrammar: (round: GrammarRound) => void;
  run?: Run;
  navigate: (path: string, replace?: boolean) => void;
  path: string;
  activeLevel: string;
  onAdvance?: () => void;
  nextTitle?: string;
}) {
  const { lang } = state;
  const page =
    path === "/practice" ? (lang === "en" ? "/listening" : "/kana") : path;

  const options =
    lang === "jp"
      ? ([
          ["/kana", "Kana"],
          ["/writing", "Çizim"],
          ["/roleplay", "Rol Yapma"],
          ["/listening", "Dinleme"],
          ["/reflex", "Refleks"],
          ["/shadowing", "Gölgeleme"],
          ["/reading", "Okuma"],
          ["/grammar", "Dil Bilgisi"],
        ] as const)
      : ([
          ["/roleplay", "Rol Yapma"],
          ["/listening", "Dinleme"],
          ["/reflex", "Refleks"],
          ["/shadowing", "Gölgeleme"],
          ["/reading", "Okuma"],
          ["/grammar", "Dil Bilgisi"],
        ] as const);

  const guided = Boolean(run?.step || run?.playlist);
  const inStory = page === "/reading" && Boolean(run?.story);
  const scope = run?.listening;
  const decks = scope
    ? library[lang].map((deck) => ({
        ...deck,
        cards: deck.cards.filter(({ id }) => scope.wordIds.includes(id)),
      }))
    : library[lang];
  const passages = scope
    ? stories[lang].filter(({ id }) => scope.storyIds.includes(id))
    : stories[lang];

  return (
    <>
      {!guided && !inStory && (
        <div className="free-tool-bar">
          <button
            type="button"
            className="audio-button free-tool-back"
            aria-label="Tekrar sayfasına dön"
            onClick={() => navigate("/decks")}
          >
            <ArrowLeft size={16} /> Geri
          </button>
          <div
            className="practice-actions practice-switch"
            role="group"
            aria-label="Serbest araçlar"
          >
            {options.map(([targetPath, label]) => (
              <button
                key={targetPath}
                className="audio-button"
                aria-pressed={page === targetPath}
                onClick={() => {
                  if (targetPath === "/writing")
                    open({ title: "Çizim", path: targetPath });
                  else navigate(targetPath);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {page === "/listening" ? (
        <Listening
          decks={decks}
          stories={passages}
          {...{
            state,
            change,
            open,
            run,
            navigate,
            activeLevel,
            onAdvance,
            nextTitle,
          }}
        />
      ) : page === "/writing" ? (
        <DrawingBoard
          library={writing}
          {...{ state, change, run, navigate, onAdvance, nextTitle }}
        />
      ) : page === "/reflex" ? (
        <Reflex
          {...{
            state,
            change,
            activeLevel,
            run,
            navigate,
            onAdvance,
            nextTitle,
          }}
        />
      ) : page === "/shadowing" ? (
        <Shadowing
          decks={decks}
          stories={passages}
          {...{ state, change, navigate, activeLevel }}
        />
      ) : page === "/roleplay" ? (
        <RoleplayHub
          scenarios={roleplays}
          state={state}
          open={open}
          navigate={navigate}
        />
      ) : page === "/reading" ? (
        <Reading
          storyId={run?.story}
          open={open}
          guided={guided}
          back={() => {
            navigate(guided ? "/" : "/reading", true);
            if (!guided)
              window.history.replaceState({ story: run?.story }, "");
          }}
          stories={stories[lang]}
          {...{ state, change, onAdvance, nextTitle }}
        />
      ) : page === "/grammar" ? (
        grammar[lang].length ? (
          <GrammarList
            lessons={grammar[lang]}
            state={state}
            activeLevel={activeLevel}
            start={startGrammar}
          />
        ) : (
          <p role="status">İçerik yükleniyor…</p>
        )
      ) : page === "/kana" && lang === "jp" ? (
        <Kana
          {...{
            state,
            change,
            open,
            navigate,
            run,
            sounds,
            writing,
            onAdvance,
            nextTitle,
          }}
        />
      ) : (
        <section className="panel practice-panel text-center">
          <h2>Bu adım artık açık değil</h2>
          <p>Bağlantı süresi dolmuş veya dil değiştirilmiş olabilir.</p>
          <button className="primary" onClick={() => navigate("/")}>
            Yola Dön
          </button>
        </section>
      )}
    </>
  );
}
