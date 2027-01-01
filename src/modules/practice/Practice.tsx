import type { Library, WritingLibrary, Sound } from "../../data";
import type { State, Change } from "../../db/storage";
import type { Run, Destination } from "../../engine/session";
import type { StoryLibrary } from "../reading/model";
import { DrawingBoard } from "./DrawingBoard";
import { Listening } from "./Listening";
import { Kana } from "./Kana";
import "./practice.css";

export function Practice({
  library,
  stories,
  writing,
  state,
  change,
  sounds,
  open,
  run,
  navigate,
  path,
}: {
  library: Library;
  stories: StoryLibrary;
  writing: WritingLibrary;
  state: State;
  change: Change;
  sounds: Sound[];
  open: (d: Destination) => void;
  run?: Run;
  navigate: (path: string) => void;
  path: string;
}) {
  const { lang } = state;
  const page =
    path === "/practice" ? (lang === "en" ? "/listening" : "/kana") : path;
  const options = [
    ["/kana", "Kana"],
    ["/writing", "Çizim"],
    ["/listening", "Dinleme"],
  ];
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
      <div
        className="practice-actions practice-switch"
        role="group"
        aria-label="Alıştırma türü"
      >
        {options
          .filter(([path]) => lang === "jp" || path === "/listening")
          .map(([path, label]) => (
            <button
              key={path}
              className="audio-button"
              aria-pressed={page === path}
              onClick={() => {
                if (path === "/writing") open({ title: "Çizim", path });
                else navigate(path);
              }}
            >
              {label}
            </button>
          ))}
        <button className="audio-button" onClick={() => navigate("/reading")}>
          Okuma
        </button>
        {lang === "en" && (
          <button
            className="audio-button"
            onClick={async () => {
              if (await change({ ...state, lang: "jp" })) navigate("/writing");
            }}
          >
            Japonca çizime geç
          </button>
        )}
      </div>
      {page === "/listening" ? (
        <Listening
          decks={decks}
          stories={passages}
          {...{ state, change, open, run }}
        />
      ) : page === "/writing" ? (
        <DrawingBoard library={writing} {...{ state, change, run }} />
      ) : (
        <Kana {...{ state, change, open, run, sounds, writing }} />
      )}
    </>
  );
}
