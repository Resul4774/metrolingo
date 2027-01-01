import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  BriefcaseBusiness,
  ChevronRight,
  Layers,
  MessagesSquare,
  TrainFront,
} from "lucide-react";
import { useFilter } from "../../components/Filter";
import type { Card, Deck } from "../../data";
import type { State } from "../../db/storage";
import {
  deckFilterOptions,
  deckGroupLabel,
  effectiveScopeLabel,
  groupDecksByLevel,
} from "../../engine/scope";
import { readingDeckId } from "../reading/model";

const deckIcons: Record<string, typeof MessagesSquare> = {
  daily: MessagesSquare,
  travel: TrainFront,
  work: BriefcaseBusiness,
  b1_workplace: BriefcaseBusiness,
};

export function ReviewView({
  state,
  decks,
  activeLevel,
  loadingDecks,
  now,
  due,
  hardCount,
  pendingGrammarCount,
  onTour,
  onReviewDue,
  onReviewHard,
  onReviewGrammar,
  onOpenDeck,
}: {
  state: State;
  decks: Deck[];
  activeLevel: string;
  loadingDecks: boolean;
  now: number;
  due: number;
  hardCount: number;
  pendingGrammarCount: number;
  onTour: () => void;
  onReviewDue: () => void;
  onReviewHard: () => void;
  onReviewGrammar: () => void;
  onOpenDeck: (name: string, cards: Card[]) => void;
}) {
  const { lang, progress } = state;
  const jp = lang === "jp";
  const search = useFilter("Deste veya kelime ara");
  const filterOptions = deckFilterOptions(lang);
  const [selectedLevel, setSelectedLevel] = useState("Tümü");
  const activeFilter = filterOptions.includes(selectedLevel)
    ? selectedLevel
    : "Tümü";

  const learned = (c: Card) => progress[c.id]?.reps > 0;
  const filteredDecks = decks.filter((d) => {
    const matchesSearch =
      search.matches(d.name, d.id) ||
      d.cards.some((c) =>
        search.matches(c.front, c.meaning, c.romaji, c.furigana),
      );
    if (!matchesSearch) return false;
    if (search.active || activeFilter === "Tümü") return true;
    return deckGroupLabel(lang, d.id) === activeFilter;
  });

  const groups = groupDecksByLevel(lang, filteredDecks);
  const tourScopeLabel = effectiveScopeLabel(
    lang,
    activeLevel,
    activeLevel === "Kana",
  );
  const totalCards = decks.reduce((sum, d) => sum + d.cards.length, 0);

  return (
    <section className="review-page" aria-label="Tekrar ve Desteler">
      <div className="panel review-hero">
        <button
          className="primary"
          disabled={!totalCards}
          onClick={onTour}
        >
          10 Kartlık Metro Turu <ArrowRight />
        </button>
        <small className="review-scope-note">
          Aktif seviye kapsamı: <b>{tourScopeLabel}</b> (üst seviyeler karışmaz)
        </small>
        <div className="review-actions">
          {due > 0 && (
            <button
              className="audio-button practice-emphasis"
              onClick={onReviewDue}
            >
              {due} kartı şimdi tekrar et
            </button>
          )}
          {hardCount > 0 && (
            <button className="audio-button" onClick={onReviewHard}>
              Takıldığın kartları yeniden dene · {hardCount}
            </button>
          )}
          <button
            className="audio-button"
            disabled={!pendingGrammarCount}
            onClick={onReviewGrammar}
          >
            {pendingGrammarCount} dil bilgisi hatanı tekrar et
          </button>
        </div>
      </div>

      {search.bar}

      <div
        className="level-filter-pills"
        role="group"
        aria-label="Deste seviye filtresi"
      >
        {filterOptions.map((option) => (
          <button
            key={option}
            className="audio-button"
            aria-pressed={activeFilter === option}
            onClick={() => setSelectedLevel(option)}
          >
            {option}
          </button>
        ))}
      </div>

      {loadingDecks ? (
        <p role="status">Desteler yükleniyor…</p>
      ) : !groups.length ? (
        <p role="status">Deste bulunamadı.</p>
      ) : (
        <div className="deck-groups">
          {groups.map(({ level, decks: levelDecks }) => (
            <section
              key={level}
              className="deck-group"
              aria-label={`${level} desteleri`}
            >
              <h2 className="deck-group-title">{level}</h2>
              <div className="decks">
                {levelDecks.map(({ id, name, cards }) => {
                  const Icon = deckIcons[id] ?? Layers;
                  const total = cards.filter(learned).length;
                  const deckDue = cards.filter(
                    (c) => progress[c.id]?.due <= now,
                  ).length;
                  return (
                    <button
                      key={id}
                      className="deck panel"
                      onClick={() => onOpenDeck(name, cards)}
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
                        <div className="deck-head">
                          <strong>{name}</strong>
                          <span
                            className="due-badge"
                            data-due={deckDue > 0 ? "true" : "false"}
                          >
                            {deckDue} tekrar bekliyor
                          </span>
                        </div>
                        <small>
                          {cards.length} kart · {total} öğrenildi
                        </small>
                        <progress value={total} max={cards.length} />
                      </div>
                      <ChevronRight size={20} />
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
