import { useEffect, useRef, useState } from "react";
import { ArrowRight, Compass, Sparkles, X } from "lucide-react";
import type { Lang } from "../data";

type PlacementChoice = {
  id: string;
  label: string;
  detail: string;
  level?: string;
  subLevels?: { level: string; label: string; detail: string }[];
};

const EN_CHOICES: PlacementChoice[] = [
  {
    id: "en-a1",
    label: "Sıfırdan başlıyorum (A1)",
    detail: "Günlük temel kalıplar, selamlaşma ve ilk cümleler",
    level: "A1",
  },
  {
    id: "en-a2",
    label: "Temel bilgim var (A2)",
    detail: "İş, seyahat, geçmiş ve gelecek zaman kalıpları",
    level: "A2",
  },
  {
    id: "en-b1",
    label: "Orta seviye (B1)",
    detail: "Öbek fiiller, günlük problemler ve akıcı iletişim",
    level: "B1",
  },
  {
    id: "en-adv",
    label: "İleri (B2 / C1)",
    detail: "Tartışma, liderlik ve kurumsal üst düzey nüanslar",
    subLevels: [
      { level: "B2", label: "B2 ile başla", detail: "Üst-Orta" },
      { level: "C1", label: "C1 ile başla", detail: "İleri" },
    ],
  },
];

const JP_CHOICES: PlacementChoice[] = [
  {
    id: "jp-kana",
    label: "Sıfırdan başlıyorum (Hiragana ile başla)",
    detail: "Satır satır Hiragana, Katakana ve ilk gerçek kelimeler",
    level: "Kana",
  },
  {
    id: "jp-n5",
    label: "Alfabeleri biliyorum (N5'ten başla)",
    detail: "Temel Japonca kelime, edat mantığı ve ilk Kanjiler",
    level: "N5",
  },
  {
    id: "jp-n4",
    label: "Temelim var (N4'ten başla)",
    detail: "Günlük konuşma, fiil çekimleri ve orta-temel Kanjiler",
    level: "N4",
  },
  {
    id: "jp-adv",
    label: "Orta / İleri (N3+ seç)",
    detail: "N3, N2 veya N1 yol haritasından devam et",
    subLevels: [
      { level: "N3", label: "N3 ile başla", detail: "Orta" },
      { level: "N2", label: "N2 ile başla", detail: "Üst-Orta" },
      { level: "N1", label: "N1 ile başla", detail: "İleri" },
    ],
  },
];

export function Onboarding({
  lang,
  currentLevel,
  onSelect,
  onCancel,
}: {
  lang: Lang;
  currentLevel?: string;
  onSelect: (level: string) => void;
  onCancel?: () => void;
}) {
  const jp = lang === "jp";
  const choices = jp ? JP_CHOICES : EN_CHOICES;
  const [expandedId, setExpandedId] = useState<string | null>(() => {
    if (!currentLevel) return null;
    const match = choices.find((c) =>
      c.subLevels?.some((s) => s.level === currentLevel),
    );
    return match?.id ?? null;
  });
  const subLevelsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!expandedId) return;
    const frame = requestAnimationFrame(() => {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      subLevelsRef.current?.scrollIntoView({
        block: "nearest",
        behavior: reduced ? "auto" : "smooth",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [expandedId]);

  return (
    <section
      className="panel onboarding-card"
      aria-labelledby="onboarding-heading"
    >
      <div className="row onboarding-head">
        <span className="onboarding-badge">
          <Compass size={16} aria-hidden />{" "}
          {jp ? "Japonca Yolculuğun" : "İngilizce Yolculuğun"}
        </span>
        {onCancel && (
          <button
            type="button"
            className="square"
            aria-label="Seviye seçimini kapat"
            onClick={onCancel}
          >
            <X />
          </button>
        )}
      </div>

      <h1 id="onboarding-heading">
        {jp ? "Japoncada şu an neredesin?" : "İngilizcede şu an neredesin?"}
      </h1>
      <p className="onboarding-subtitle">
        Başlangıç noktanı seç; tek bir net yol haritasında adım adım ilerle.
        İstediğin zaman Profil’den değiştirebilirsin.
      </p>

      <div className="onboarding-options" role="group" aria-label="Başlangıç seviyesi">
        {choices.map((item) => {
          const isSubOpen = expandedId === item.id;
          const isCurrent =
            item.level === currentLevel ||
            Boolean(item.subLevels?.some((s) => s.level === currentLevel));
          return (
            <div key={item.id} className="onboarding-option-wrap">
              <button
                type="button"
                className="onboarding-option"
                aria-pressed={isCurrent || isSubOpen}
                aria-expanded={item.subLevels ? isSubOpen : undefined}
                onClick={() => {
                  if (item.level) {
                    onSelect(item.level);
                  } else if (item.subLevels) {
                    setExpandedId((prev) => (prev === item.id ? null : item.id));
                  }
                }}
              >
                <span className="onboarding-option-icon" aria-hidden>
                  <Sparkles size={18} />
                </span>
                <span className="onboarding-option-text">
                  <strong>{item.label}</strong>
                  <small>{item.detail}</small>
                </span>
                <ArrowRight size={18} className="onboarding-arrow" aria-hidden />
              </button>

              {item.subLevels && isSubOpen && (
                <div
                  ref={subLevelsRef}
                  className="onboarding-sublevels"
                  role="group"
                  aria-label="İleri seviye seçimi"
                >
                  {item.subLevels.map((sub) => (
                    <button
                      key={sub.level}
                      type="button"
                      className="audio-button onboarding-sub-btn"
                      aria-pressed={currentLevel === sub.level}
                      onClick={() => onSelect(sub.level)}
                    >
                      <strong>{sub.level}</strong>
                      <small>{sub.detail}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
