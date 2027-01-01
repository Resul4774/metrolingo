import { Flame, Target } from "lucide-react";
import type { Library } from "../../data";
import {
  catalogCardIds,
  catalogJapaneseRoleplaySteps,
  catalogKanjiIds,
  catalogLessonIds,
  catalogStoryIds,
} from "../../data/catalog";
import type { State } from "../../db/storage";
import { totalActivity } from "../../engine/activity";
import { day, streak } from "../../engine/srs";
import type { GrammarLibrary } from "../grammar/model";
import type { StoryLibrary } from "../reading/model";
import "./stats.css";

const titles = { en: "İngilizce A1–C1", jp: "Japonca Kana–N1" };
const shortDate = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "short",
});
const fullDate = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long" });

export function Stats({
  state,
  library,
  grammar,
  stories,
  now,
}: {
  state: State;
  library: Library;
  grammar: GrammarLibrary;
  stories: StoryLibrary;
  now: number;
}) {
  const activity = totalActivity(state.activity);
  const today = new Date(now);
  const dailyDone = state.activity[state.lang][day(today)] ?? 0;
  const days = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(today);
    date.setDate(date.getDate() + index - 13);
    return date;
  });
  return (
    <div className="dashboard">
      <section className="panel dashboard-panel">
        <h2>Metro hedefi</h2>
        <div className="dashboard-overview">
          <div>
            <Flame size={21} aria-hidden />
            <strong>{streak(activity, today)} gün</strong>
            <small>Günlük seri</small>
          </div>
          <div>
            <Target size={21} aria-hidden />
            <strong>{dailyDone} / 10 etkinlik</strong>
            <small>{titles[state.lang]} · Bugün</small>
          </div>
        </div>
        <progress
          aria-label="Bugünkü metro hedefi"
          max={10}
          value={Math.min(dailyDone, 10)}
        />
      </section>
      <section className="panel dashboard-panel">
        <h2>Son 14 gün</h2>
        <ul className="activity-grid" aria-label="14 günlük etkinlik">
          {days.map((date) => {
            const key = day(date);
            const count = activity[key] ?? 0;
            return (
              <li
                key={key}
                data-level={Math.min(count, 3)}
                aria-current={key === day(today) ? "date" : undefined}
                title={`${fullDate.format(date)} · ${count} etkinlik`}
              >
                <time dateTime={key}>{shortDate.format(date)}</time>
                <strong>
                  {count}
                  <span className="sr-only"> etkinlik</span>
                </strong>
              </li>
            );
          })}
        </ul>
      </section>
      <div className="dashboard-languages">
        {(["en", "jp"] as const).map((lang) => {
          const staticCardIds = catalogCardIds(lang);
          const savedCardIds = Object.keys(state.reading.vocabulary[lang]);
          const allCardIds = [...staticCardIds, ...savedCardIds];
          const mastered = allCardIds.filter(
            (id) => (state.progress[id]?.reps ?? 0) >= 3,
          ).length;
          const lessonIds = catalogLessonIds(lang);
          const results = lessonIds.flatMap(
            (id) => state.grammar.lessons[id] ?? [],
          );
          const attempts = results.reduce(
            (sum, result) => sum + result.attempts,
            0,
          );
          const correct = results.reduce(
            (sum, result) => sum + result.correct,
            0,
          );
          const completed = results.filter(
            (result) => result.completions > 0,
          ).length;
          const storyIds = catalogStoryIds(lang);
          const read = storyIds.filter(
            (id) => state.reading.stories[id]?.completed,
          ).length;
          const writing = Object.values(state.writing);
          return (
            <section
              className="panel dashboard-panel"
              key={lang}
              aria-labelledby={`stats-${lang}`}
            >
              <h2 id={`stats-${lang}`}>{titles[lang]}</h2>
              <dl className="dashboard-metrics">
                <div>
                  <dt>Pekiştirilen kartlar</dt>
                  <dd>
                    {mastered} / {allCardIds.length}
                  </dd>
                </div>
                <div>
                  <dt>Tamamlanan dil bilgisi dersleri</dt>
                  <dd>
                    {completed} / {lessonIds.length}
                  </dd>
                </div>
                <div>
                  <dt>Dil bilgisi doğruluğu</dt>
                  <dd>
                    {attempts
                      ? `%${Math.round((correct * 100) / attempts)}`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Tamamlanan hikâyeler</dt>
                  <dd>
                    {read} / {storyIds.length}
                  </dd>
                </div>
                {lang === "jp" && (
                  <>
                    <div>
                      <dt>Çalışılan karakterler</dt>
                      <dd>{writing.length}</dd>
                    </div>
                    <div>
                      <dt>Oldu işaretli karakterler</dt>
                      <dd>
                        {writing.filter((result) => result.mastered).length}
                      </dd>
                    </div>
                    <div>
                      <dt>Çalışılan Kanji</dt>
                      <dd>
                        {catalogKanjiIds.filter((id) => state.writing[id]).length} / {catalogKanjiIds.length}
                      </dd>
                    </div>
                    <div>
                      <dt>Tamamlanan rol yapma sahneleri</dt>
                      <dd>
                        {catalogJapaneseRoleplaySteps.filter((step) => state.completed[step]).length} / {catalogJapaneseRoleplaySteps.length}
                      </dd>
                    </div>
                  </>
                )}
                <div>
                  <dt>Tamamlanan dinleme alıştırmaları</dt>
                  <dd>{state.listening[lang].completed}</dd>
                </div>
              </dl>
            </section>
          );
        })}
      </div>
      <small>
        Bir kart, “Tekrar” seçilmeden art arda üç kez değerlendirildiğinde
        pekiştirilmiş sayılır.
      </small>
    </div>
  );
}
