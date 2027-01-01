import { useEffect, useState } from "react";
import {
  ChevronRight,
  Compass,
  Download,
  Lock,
  Moon,
  Share2,
  Sun,
  Upload,
  Vibrate,
} from "lucide-react";
import { Onboarding } from "../../components/Onboarding";
import type { Library } from "../../data";
import { levelIndex, levels } from "../../data/curriculum/builder";
import {
  backupFile,
  download,
  readLastBackupAt,
  recordBackup,
  type Change,
  type State,
} from "../../db/storage";
import { totalActivity } from "../../engine/activity";
import { triggerHaptic } from "../../engine/haptics";
import { Options } from "../flashcards/Session";
import type { GrammarLibrary } from "../grammar/model";
import { AudioSettingsPanel } from "../practice/Audio";
import type { StoryLibrary } from "../reading/model";
import { Stats } from "../stats/Stats";

const backupReminderInterval = 7 * 24 * 60 * 60 * 1000;
const backupDate = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "medium",
  timeStyle: "short",
});

function hasStudyProgress(state: State) {
  return (
    Object.values(totalActivity(state.activity)).some((count) => count > 0) ||
    Object.keys(state.progress).length > 0 ||
    Object.keys(state.completed).length > 0 ||
    Object.keys(state.grammar.lessons).length > 0 ||
    Object.keys(state.grammar.mistakes).length > 0 ||
    Object.keys(state.reading.stories).length > 0 ||
    Object.values(state.reading.vocabulary).some(
      (cards) => Object.keys(cards).length > 0,
    ) ||
    Object.keys(state.writing).length > 0 ||
    Object.values(state.listening).some(
      ({ completed, answered }) => completed > 0 || answered > 0,
    )
  );
}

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
  const [lastBackupAt, setLastBackupAt] = useState<string>();
  const [backupStatus, setBackupStatus] = useState("");
  const [backingUp, setBackingUp] = useState(false);
  const lastBackupTime = lastBackupAt ? Date.parse(lastBackupAt) : NaN;
  const showBackupReminder =
    now - lastBackupTime >= backupReminderInterval && hasStudyProgress(state);

  useEffect(() => {
    void readLastBackupAt()
      .then((stored) => setLastBackupAt((current) => current ?? stored))
      .catch(() => {});
  }, []);

  async function exportBackup(share: boolean) {
    setBackingUp(true);
    setBackupStatus("");
    try {
      const file = backupFile(state);
      let shared = false;
      let status = "Yedek JSON olarak indirildi.";
      if (share) {
        try {
          if (navigator.canShare?.({ files: [file] }) && navigator.share) {
            await navigator.share({
              files: [file],
              title: "MetroLingo Yedeği",
              text: "MetroLingo ilerleme yedeğim",
            });
            shared = true;
            status = "Yedek paylaşım uygulamasına gönderildi.";
          } else {
            status = "Bu tarayıcı dosya paylaşımını desteklemiyor. " + status;
          }
        } catch (error) {
          if (error instanceof Error && error.name === "AbortError") return;
          status = "Yedek paylaşılamadı. " + status;
        }
      }
      if (!shared) download(file);
      try {
        setLastBackupAt(await recordBackup());
      } catch {
        status += " Son yedek zamanı kaydedilemedi.";
      }
      setBackupStatus(status);
    } catch {
      setBackupStatus("Yedek oluşturulamadı. Yeniden dene.");
    } finally {
      setBackingUp(false);
    }
  }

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
      <section
        className="panel settings backup-settings"
        aria-labelledby="backup-heading"
      >
        <h2 id="backup-heading">Yedekleme</h2>
        <small>
          Seviye yerleştirmen, yol adımların, kart, dil bilgisi, okuma, çizim ve
          dinleme ilerlemen ile ayarların JSON yedeğine dâhildir (v1–v6 uyumlu).
        </small>
        <div className="backup-details">
          <small>
            Son yedek:{" "}
            {Number.isFinite(lastBackupTime) ? (
              <time dateTime={lastBackupAt}>
                {backupDate.format(lastBackupTime)}
              </time>
            ) : (
              "Henüz yok"
            )}
          </small>
          {showBackupReminder && (
            <small>
              İlerlemeni kaybetmemek için tek tıkla Drive veya WhatsApp'a
              yedekle
            </small>
          )}
          <small role="status">{backupStatus}</small>
        </div>
        <button
          type="button"
          disabled={backingUp}
          onClick={() => void exportBackup(true)}
        >
          <Share2 /> Yedeği Paylaş (Drive / WhatsApp)
        </button>
        <button
          type="button"
          disabled={backingUp}
          onClick={() => void exportBackup(false)}
        >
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
