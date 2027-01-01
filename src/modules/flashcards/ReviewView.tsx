import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  BriefcaseBusiness,
  ChevronDown,
  ChevronRight,
  Headphones,
  Layers,
  MessagesSquare,
  PenTool,
  RotateCcw,
  Sparkles,
  TrainFront,
  Volume2,
  Wrench,
  Zap,
} from "lucide-react";
import { useFilter } from "../../components/Filter";
import type { Card, Deck } from "../../data";
import type { State } from "../../db/storage";
import {
  deckFilterOptions,
  deckGroupLabel,
  groupDecksByLevel,
} from "../../engine/scope";
import { readingDeck, readingDeckId } from "../reading/model";

const deckIcons: Record<string, typeof MessagesSquare> = {
  daily: MessagesSquare,
  travel: TrainFront,
  work: BriefcaseBusiness,
  b1_workplace: BriefcaseBusiness,
};

export function ReviewView({
  state,
  decks,
  loadingDecks,
  now,
  due,
  hardCount,
  pendingGrammarCount,
  reflexMistakesCount,
  onTour,
  onReviewDue,
  onReviewHard,
  onReviewGrammar,
  onReviewReflex,
  onOpenDeck,
  onOpenTool,
}: {
  state: State;
  decks: Deck[];
  activeLevel: string;
  loadingDecks: boolean;
  now: number;
  due: number;
  hardCount: number;
  pendingGrammarCount: number;
  reflexMistakesCount: number;
  onTour: () => void;
  onReviewDue: () => void;
  onReviewHard: () => void;
  onReviewGrammar: () => void;
  onReviewReflex: () => void;
  onOpenDeck: (name: string, cards: Card[]) => void;
  onOpenTool: (
    tool:
      | "/writing"
      | "/shadowing"
      | "/reflex"
      | "/kana"
      | "/listening"
      | "/reading"
      | "/grammar"
      | "/roleplay",
  ) => void;
}) {
  const { lang, progress } = state;
  const jp = lang === "jp";
  const personal = readingDeck(state.reading, lang);
  const personalLearned = personal.cards.filter(
    (c) => progress[c.id]?.reps > 0,
  ).length;
  const personalDue = personal.cards.filter(
    (c) => progress[c.id]?.due <= now,
  ).length;

  const retryChars = jp
    ? Object.entries(state.writing).filter(([, res]) => !res.mastered).length
    : 0;

  const [showDeckBrowser, setShowDeckBrowser] = useState(false);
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
  const totalCards = decks.reduce((sum, d) => sum + d.cards.length, 0);

  return (
    <section className="review-page" aria-label="Tekrar merkezi">
      {/* 1. Due SRS Reviews */}
      <article className="panel review-card">
        <div className="row">
          <h2>
            <RotateCcw size={19} aria-hidden /> Zamanı Gelen Tekrarlar
          </h2>
          <span className="due-badge" data-due={due > 0 ? "true" : "false"}>
            {due} kart
          </span>
        </div>
        {due > 0 ? (
          <>
            <p>
              Unutmadan pekiştirmek için zamanı gelen {due} kart seni bekliyor.
            </p>
            <button className="primary" onClick={onReviewDue}>
              {due} Kartı Şimdi Tekrar Et <ArrowRight size={19} />
            </button>
          </>
        ) : (
          <p className="review-calm-note">
            Şu an zamanı gelen kart yok. <b>Yol</b>’dan yeni bir adım
            tamamladıkça tekrarların burada otomatik planlanır.
          </p>
        )}
      </article>

      {/* 2. Mistake Recovery */}
      <article className="panel review-card">
        <h2>
          <Sparkles size={19} aria-hidden /> Hata Kurtarma
        </h2>
        <div className="review-stack">
          <button
            type="button"
            className="audio-button review-row-btn"
            disabled={hardCount === 0}
            onClick={onReviewHard}
          >
            <span>Takıldığın kartlar</span>
            <span
              className="due-badge"
              data-due={hardCount > 0 ? "true" : "false"}
            >
              {hardCount} kart
            </span>
          </button>

          <button
            type="button"
            className="audio-button review-row-btn"
            disabled={pendingGrammarCount === 0}
            onClick={onReviewGrammar}
          >
            <span>Hatalı dil bilgisi soruları</span>
            <span
              className="due-badge"
              data-due={pendingGrammarCount > 0 ? "true" : "false"}
            >
              {pendingGrammarCount} soru
            </span>
          </button>

          <button
            type="button"
            className="audio-button review-row-btn"
            disabled={reflexMistakesCount === 0}
            onClick={onReviewReflex}
          >
            <span>Hatalı refleks soruları</span>
            <span
              className="due-badge"
              data-due={reflexMistakesCount > 0 ? "true" : "false"}
            >
              {reflexMistakesCount} soru
            </span>
          </button>

          {jp && retryChars > 0 && (
            <button
              type="button"
              className="audio-button review-row-btn"
              onClick={() => onOpenTool("/writing")}
            >
              <span>Tekrar çizilecek karakterler</span>
              <span className="due-badge" data-due="true">
                {retryChars} karakter
              </span>
            </button>
          )}
        </div>
      </article>

      {/* 3. Saved Reading Words */}
      <article className="panel review-card">
        <div className="row">
          <h2>
            <Bookmark size={19} aria-hidden /> Okumadan Kaydedilenler
          </h2>
          <span
            className="due-badge"
            data-due={personalDue > 0 ? "true" : "false"}
          >
            {personal.cards.length} kelime
          </span>
        </div>
        {personal.cards.length > 0 ? (
          <button
            type="button"
            className="deck panel saved-words-btn"
            onClick={() => onOpenDeck(personal.name, personal.cards)}
          >
            <i>
              <Bookmark />
            </i>
            <div>
              <div className="deck-head">
                <strong>{personal.name}</strong>
                <span
                  className="due-badge"
                  data-due={personalDue > 0 ? "true" : "false"}
                >
                  {personalDue} tekrar bekliyor
                </span>
              </div>
              <small>
                {personal.cards.length} kart · {personalLearned} öğrenildi
              </small>
              <progress value={personalLearned} max={personal.cards.length} />
            </div>
            <ChevronRight size={20} />
          </button>
        ) : (
          <p className="review-calm-note">
            Mini hikâyelerde anlamını merak ettiğin bir sözcüğe dokunup{" "}
            <b>Desteme Ekle</b> dediğinde burada görünür.
          </p>
        )}
      </article>

      {/* 4. Optional Compact "Serbest Araçlar" Accordion at the very bottom */}
      <details className="panel free-tools-drawer">
        <summary>
          <span className="free-tools-summary">
            <Wrench size={17} aria-hidden />
            <span>
              <strong>Serbest Araçlar</strong>
              <small>
                {jp
                  ? "Rol Yapma, Çizim, Gölgeleme, Refleks, Kana ve Desteler"
                  : "Rol Yapma, Gölgeleme, Refleks, Dinleme, Okuma ve Desteler"}
              </small>
            </span>
            <ChevronDown size={18} className="free-tools-chevron" aria-hidden />
          </span>
        </summary>

        <div className="free-tools-body">
          <div className="free-tools-grid">
            {jp && (
              <button
                type="button"
                className="audio-button"
                onClick={() => onOpenTool("/writing")}
              >
                <PenTool size={16} /> Çizim Tahtası
              </button>
            )}
            <button
              type="button"
              className="audio-button"
              onClick={() => onOpenTool("/roleplay")}
            >
              <MessagesSquare size={16} /> Rol Yapma
            </button>
            <button
              type="button"
              className="audio-button"
              onClick={() => onOpenTool("/shadowing")}
            >
              <Headphones size={16} /> Gölgeleme
            </button>
            <button
              type="button"
              className="audio-button"
              onClick={() => onOpenTool("/reflex")}
            >
              <Zap size={16} /> {jp ? "Çekim & Edat Refleksi" : "Kontrast Refleksi"}
            </button>
            {jp && (
              <button
                type="button"
                className="audio-button"
                onClick={() => onOpenTool("/kana")}
              >
                <Sparkles size={16} /> Kana Atölyesi
              </button>
            )}
            <button
              type="button"
              className="audio-button"
              onClick={() => onOpenTool("/listening")}
            >
              <Volume2 size={16} /> Dinleme
            </button>
            <button
              type="button"
              className="audio-button"
              onClick={() => onOpenTool("/reading")}
            >
              <BookOpen size={16} /> Okuma
            </button>
            <button
              type="button"
              className="audio-button"
              onClick={() => onOpenTool("/grammar")}
            >
              <Layers size={16} /> Dil Bilgisi
            </button>
            <button
              type="button"
              className="audio-button"
              disabled={!totalCards}
              onClick={onTour}
            >
              <RotateCcw size={16} /> 10 Kartlık Metro Turu
            </button>
          </div>

          <div className="free-decks-toggle">
            <button
              type="button"
              className="audio-button"
              aria-expanded={showDeckBrowser}
              onClick={() => setShowDeckBrowser((v) => !v)}
            >
              <Layers size={16} />{" "}
              {showDeckBrowser ? "Desteleri Gizle" : "Tüm Destelere Göz At"}
            </button>
          </div>

          {showDeckBrowser && (
            <div className="free-deck-browser">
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
                      <h3 className="deck-group-title">{level}</h3>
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
            </div>
          )}
        </div>
      </details>
    </section>
  );
}
