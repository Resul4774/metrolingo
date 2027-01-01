import { useState } from "react";
import {
  ChevronRight,
  Compass,
  Download,
  Lock,
  Moon,
  Sun,
  Upload,
  Vibrate,
} from "lucide-react";
import { Onboarding } from "../../components/Onboarding";
import type { Library } from "../../data";
import { levelIndex, levels } from "../../data/curriculum/builder";
import { download, read, type Change, type State } from "../../db/storage";
import { triggerHaptic } from "../../engine/haptics";
import { Options } from "../flashcards/Session";
import type { GrammarLibrary } from "../grammar/model";
import { AudioSettingsPanel } from "../practice/Audio";
import type { StoryLibrary } from "../reading/model";
import { Stats } from "../stats/Stats";

export function Profile({
  state,
  change,
  library,
  grammar,
  stories,
  now,
  activeLevel,
  onSelectLevel,
  onChangePlacement,
  onUpload,
}: {
  state: State;
  change: Change;
  library: Library;
  grammar: GrammarLibrary;
  stories: StoryLibrary;
  now: number;
  activeLevel: string;
  onSelectLevel: (level: string) => void;
  onChangePlacement: (level: string) => void;
  onUpload: (file: File) => void;
}) {
  const [editingPlacement, setEditingPlacement] = useState(false);
  const { lang, light } = state;
  const jp = lang === "jp";
  const options = levels[lang];
  const placementLevel = state.placement[lang] ?? options[0];
  const unlockedIdx = Math.max(
    levelIndex(lang, placementLevel),
    levelIndex(lang, state.unlockedLevel[lang] ?? placementLevel),
  );

  return (
    <div className="profile-page">
      {/* 1. Language Level Switcher & Placement Reset */}
      <section className="panel profile-placement">
        <div className="row">
          <div>
            <h2>
              <Compass size={19} aria-hidden />{" "}
              {jp ? "Japonca Seviyen" : "İngilizce Seviyen"}
            </h2>
            <small>
              Başlangıç noktan: <b>{placementLevel}</b> · Aktif yol:{" "}
              <b>{activeLevel}</b>
            </small>
          </div>
        </div>

        <div
          className="profile-level-pills"
          role="group"
          aria-label="Açık seviyeler"
        >
          {options.map((lvl, idx) => {
            const locked = idx > unlockedIdx;
            return (
              <button
                key={lvl}
                type="button"
                className="audio-button"
                aria-pressed={lvl === activeLevel}
                disabled={locked}
                onClick={() => onSelectLevel(lvl)}
              >
                {locked && <Lock size={13} aria-hidden />} {lvl}
              </button>
            );
          })}
        </div>

        {editingPlacement ? (
          <Onboarding
            lang={lang}
            currentLevel={placementLevel}
            onCancel={() => setEditingPlacement(false)}
            onSelect={(lvl) => {
              onChangePlacement(lvl);
              setEditingPlacement(false);
            }}
          />
        ) : (
          <button
            type="button"
            className="audio-button"
            onClick={() => setEditingPlacement(true)}
          >
            Başlangıç Seviyesini Değiştir / Sıfırla
          </button>
        )}
      </section>

      {/* 2. Daily Streak, Unified Goal, 14-day Heatmap & Mastery Stats */}
      <Stats {...{ state, library, grammar, stories, now }} />

      {/* 3. Audio & Metro Silent Settings */}
      <AudioSettingsPanel {...{ state, change }} />

      {/* 4. Appearance, Haptics & Japanese Reading Aids */}
      <section className="panel settings">
        <h2>Görünüm ve Yardım</h2>
        <button
          aria-label={light ? "Koyu temaya geç" : "Açık temaya geç"}
          onClick={() => change({ ...state, light: !light })}
        >
          {light ? <Sun /> : <Moon />}
          {light ? "Açık" : "Koyu"} tema <ChevronRight className="ml-auto" />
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
          Titreşim Geri Bildirimi · {state.haptics ? "Açık" : "Kapalı"}
        </button>
        <strong>Japonca okuma yardımı</strong>
        <small>
          Bu ayarlar kart arka yüzündeki ve okuma/dil bilgisi ekranlarındaki
          okunuş etiketlerini değiştirir.
        </small>
        <Options state={state} change={change} />
      </section>

      {/* 5. Backup & Restore */}
      <section className="panel settings">
        <h2>Yedekleme</h2>
        <small>
          Seviye yerleştirmen, yol adımların, kart, dil bilgisi, okuma, çizim ve
          dinleme ilerlemen ile ayarların JSON yedeğine dâhildir (v1–v6 uyumlu).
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
              if (file) onUpload(file);
              e.target.value = "";
            }}
          />
        </label>
      </section>
    </div>
  );
}
