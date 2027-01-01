import type { JapaneseLevel } from "../data";

export type VerbClass = "godan" | "ichidan" | "suru" | "kuru";
export type ConjugationForm = "masu" | "te" | "nai" | "ta";

export type VerbEntry = {
  dict: string;
  kana: string;
  romaji: string;
  meaning: string;
  kind: VerbClass;
  level: JapaneseLevel;
};

export type ConjugatedForm = {
  text: string;
  furigana: string;
  romaji: string;
  tipTr: string;
};

export type ReflexCategory =
  | "all"
  | "conjugation"
  | "particles"
  | "articles"
  | "tense"
  | "make-do"
  | "since-for"
  | "prepositions";

export type ReflexQuestion = {
  id: string;
  level?: string;
  verbDict?: string;
  category: Exclude<ReflexCategory, "all">;
  badge: string;
  promptTr: string;
  sentence: {
    text: string;
    furigana?: string;
    romaji?: string;
  };
  options: {
    text: string;
    furigana?: string;
    romaji?: string;
  }[];
  answer: number;
  tipTr: string;
  audioText: string;
  translationTr?: string;
};

const GODAN_MASU: Record<string, [string, string]> = {
  う: ["い", "i"],
  つ: ["ち", "chi"],
  る: ["り", "ri"],
  む: ["み", "mi"],
  ぶ: ["び", "bi"],
  ぬ: ["に", "ni"],
  く: ["き", "ki"],
  ぐ: ["ぎ", "gi"],
  す: ["し", "shi"],
};

const GODAN_NAI: Record<string, [string, string]> = {
  う: ["わ", "wa"],
  つ: ["た", "ta"],
  る: ["ら", "ra"],
  む: ["ま", "ma"],
  ぶ: ["ば", "ba"],
  ぬ: ["な", "na"],
  く: ["か", "ka"],
  ぐ: ["が", "ga"],
  す: ["さ", "sa"],
};

const GODAN_TE: Record<string, [string, string]> = {
  う: ["って", "tte"],
  つ: ["って", "tte"],
  る: ["って", "tte"],
  む: ["んで", "nde"],
  ぶ: ["んで", "nde"],
  ぬ: ["んで", "nde"],
  く: ["いて", "ite"],
  ぐ: ["いで", "ide"],
  す: ["して", "shite"],
};

const GODAN_TA: Record<string, [string, string]> = {
  う: ["った", "tta"],
  つ: ["った", "tta"],
  る: ["った", "tta"],
  む: ["んだ", "nda"],
  ぶ: ["んだ", "nda"],
  ぬ: ["んだ", "nda"],
  く: ["いた", "ita"],
  ぐ: ["いだ", "ida"],
  す: ["した", "shita"],
};

const ROMAJI_ENDINGS = ["tsu", "shi", "chi", "ru", "mu", "bu", "nu", "ku", "gu", "su", "u"];

function stripRomajiEnding(romaji: string): string {
  for (const ending of ROMAJI_ENDINGS) {
    if (romaji.endsWith(ending)) return romaji.slice(0, -ending.length);
  }
  return romaji.slice(0, -1);
}

export const formLabels: Record<ConjugationForm, { short: string; full: string }> = {
  masu: { short: "ます形", full: "Kibar geniş zaman (ます)" },
  te: { short: "て形", full: "Bağlaç / rica biçimi (て)" },
  nai: { short: "ない形", full: "Kısa olumsuz (ない)" },
  ta: { short: "た形", full: "Kısa geçmiş zaman (た)" },
};

function godanTeTip(ending: string, isIku: boolean): string {
  if (isIku) {
    return "行く (gitmek) önemli bir istisnadır: く ile bitmesine rağmen 行いて değil, 行って (itte) olur!";
  }
  if ("うつる".includes(ending)) {
    return `Godan fiillerde ${ending} ile bitenler て-formunda küçük っ alıp って (tte) olur.`;
  }
  if ("むぶぬ".includes(ending)) {
    return `Godan fiillerde ${ending} ile bitenler yumuşayarak んで (nde) sesine dönüşür.`;
  }
  if (ending === "く") return "Godan fiillerde く eki て-formunda いて (ite) olur.";
  if (ending === "ぐ") return "Godan fiillerde ぐ eki yumuşayarak て-formunda いで (ide) olur.";
  return "Godan fiillerde す eki て-formunda して (shite) olur.";
}

function godanTaTip(ending: string, isIku: boolean): string {
  if (isIku) {
    return "行く (gitmek) geçmiş zamanda da istisnadır: 行いた değil, 行った (itta) olur!";
  }
  if ("うつる".includes(ending)) {
    return `て-formu gibi ${ending} ile biten Godan fiiller た-formunda った (tta) olur.`;
  }
  if ("むぶぬ".includes(ending)) {
    return `て-formu gibi ${ending} ile biten Godan fiiller た-formunda んだ (nda) olur.`;
  }
  if (ending === "く") return "Godan fiillerde く eki た-formunda いた (ita) olur.";
  if (ending === "ぐ") return "Godan fiillerde ぐ eki た-formunda いだ (ida) olur.";
  return "Godan fiillerde す eki た-formunda した (shita) olur.";
}

export function conjugateVerb(
  verb: VerbEntry,
  form: ConjugationForm,
): ConjugatedForm {
  const { dict, kana, romaji, kind } = verb;

  // Irregular する and 〜する compounds
  if (kind === "suru") {
    const stemText = dict.slice(0, -2);
    const stemKana = kana.slice(0, -2);
    const stemRomaji = romaji.endsWith("suru") ? romaji.slice(0, -4) : romaji;
    const forms: Record<ConjugationForm, [string, string, string]> = {
      masu: ["します", "shimasu", "Düzensiz する fiili kibar biçimde daima します (shimasu) olur."],
      te: ["して", "shite", "Düzensiz する fiili て-formunda して (shite) olur."],
      nai: ["しない", "shinai", "Düzensiz する fiili kısa olumsuzda しない (shinai) olur."],
      ta: ["した", "shita", "Düzensiz する fiili kısa geçmişte した (shita) olur."],
    };
    const [suffix, rSuffix, tipTr] = forms[form];
    return {
      text: stemText + suffix,
      furigana: stemKana + suffix,
      romaji: stemRomaji + rSuffix,
      tipTr,
    };
  }

  // Irregular 来る (くる)
  if (kind === "kuru") {
    const stemText = dict.slice(0, -2);
    const stemKana = kana.slice(0, -2);
    const stemRomaji = romaji.endsWith("kuru") ? romaji.slice(0, -4) : romaji;
    const forms: Record<ConjugationForm, [string, string, string, string]> = {
      masu: ["来ます", "きます", "kimasu", "Düzensiz 来る (gelmek) kibar biçimde 来ます (kimasu) okunur."],
      te: ["来て", "きて", "kite", "Düzensiz 来る (gelmek) て-formunda 来て (kite) olur."],
      nai: ["来ない", "こない", "konai", "Dikkat! 来る olumsuzda okunuş değiştirir: 来ない (konai)!"],
      ta: ["来た", "きた", "kita", "Düzensiz 来る (gelmek) kısa geçmişte 来た (kita) olur."],
    };
    const [tSuffix, kSuffix, rSuffix, tipTr] = forms[form];
    return {
      text: stemText + (dict.endsWith("来る") ? tSuffix : kSuffix),
      furigana: stemKana + kSuffix,
      romaji: stemRomaji + rSuffix,
      tipTr,
    };
  }

  // Ichidan (ru-verbs)
  if (kind === "ichidan") {
    const stemText = dict.slice(0, -1);
    const stemKana = kana.slice(0, -1);
    const stemRomaji = romaji.slice(0, -2);
    const forms: Record<ConjugationForm, [string, string, string]> = {
      masu: ["ます", "masu", "Ichidan (birinci grup) fiillerde sondaki る düşer, doğrudan ます eklenir."],
      te: ["て", "te", "Ichidan fiillerde sondaki る düşer, doğrudan て eklenir (örn. 食べて)."],
      nai: ["ない", "nai", "Ichidan fiillerde sondaki る düşer, doğrudan ない eklenir (örn. 見ない)."],
      ta: ["た", "ta", "Ichidan fiillerde sondaki る düşer, doğrudan た eklenir (örn. 起きた)."],
    };
    const [suffix, rSuffix, tipTr] = forms[form];
    return {
      text: stemText + suffix,
      furigana: stemKana + suffix,
      romaji: stemRomaji + rSuffix,
      tipTr,
    };
  }

  // Godan (u-verbs)
  const ending = kana.slice(-1);
  const stemText = dict.slice(0, -1);
  const stemKana = kana.slice(0, -1);
  const stemRomaji = stripRomajiEnding(romaji);
  const isIku = (dict === "行く" || kana === "いく") && ending === "く";

  if (form === "masu") {
    const [k, r] = GODAN_MASU[ending];
    return {
      text: stemText + k + "ます",
      furigana: stemKana + k + "ます",
      romaji: stemRomaji + r + "masu",
      tipTr: `Godan fiillerde son hece ${ending} → ${k} (i sırasına) geçer ve ます eklenir.`,
    };
  }

  if (form === "nai") {
    if (dict === "ある" && kana === "ある") {
      return {
        text: "ない",
        furigana: "ない",
        romaji: "nai",
        tipTr: "ある (var olmak) olumsuzda あらない değil, doğrudan ない (yok) olur!",
      };
    }
    const [k, r] = GODAN_NAI[ending];
    const tipTr =
      ending === "う"
        ? "Godan fiillerde う ile bitenler olumsuzda あ değil わ olur! (örn. 会う → 会わない)"
        : `Godan fiillerde son hece ${ending} → ${k} (a sırasına) geçer ve ない eklenir.`;
    return {
      text: stemText + k + "ない",
      furigana: stemKana + k + "ない",
      romaji: stemRomaji + r + "nai",
      tipTr,
    };
  }

  if (form === "te") {
    if (isIku) {
      return {
        text: "行って",
        furigana: "いって",
        romaji: "itte",
        tipTr: godanTeTip(ending, true),
      };
    }
    const [k, r] = GODAN_TE[ending];
    return {
      text: stemText + k,
      furigana: stemKana + k,
      romaji: stemRomaji + r,
      tipTr: godanTeTip(ending, false),
    };
  }

  // ta form
  if (isIku) {
    return {
      text: "行った",
      furigana: "いった",
      romaji: "itta",
      tipTr: godanTaTip(ending, true),
    };
  }
  const [k, r] = GODAN_TA[ending];
  return {
    text: stemText + k,
    furigana: stemKana + k,
    romaji: stemRomaji + r,
    tipTr: godanTaTip(ending, false),
  };
}

export const jpVerbs: VerbEntry[] = [
  // N5 core (Godan all 9 endings + tricky -iru/-eru + Ichidan + 行く + する + 来る)
  { dict: "行く", kana: "いく", romaji: "iku", meaning: "gitmek", kind: "godan", level: "N5" },
  { dict: "来る", kana: "くる", romaji: "kuru", meaning: "gelmek", kind: "kuru", level: "N5" },
  { dict: "する", kana: "する", romaji: "suru", meaning: "yapmak", kind: "suru", level: "N5" },
  { dict: "食べる", kana: "たべる", romaji: "taberu", meaning: "yemek", kind: "ichidan", level: "N5" },
  { dict: "飲む", kana: "のむ", romaji: "nomu", meaning: "içmek", kind: "godan", level: "N5" },
  { dict: "見る", kana: "みる", romaji: "miru", meaning: "görmek, izlemek", kind: "ichidan", level: "N5" },
  { dict: "起きる", kana: "おきる", romaji: "okiru", meaning: "kalkmak, uyanmak", kind: "ichidan", level: "N5" },
  { dict: "会う", kana: "あう", romaji: "au", meaning: "buluşmak", kind: "godan", level: "N5" },
  { dict: "買う", kana: "かう", romaji: "kau", meaning: "satın almak", kind: "godan", level: "N5" },
  { dict: "待つ", kana: "まつ", romaji: "matsu", meaning: "beklemek", kind: "godan", level: "N5" },
  { dict: "休む", kana: "やすむ", romaji: "yasumu", meaning: "dinlenmek", kind: "godan", level: "N5" },
  { dict: "読む", kana: "よむ", romaji: "yomu", meaning: "okumak", kind: "godan", level: "N5" },
  { dict: "遊ぶ", kana: "あそぶ", romaji: "asobu", meaning: "oynamak, eğlenmek", kind: "godan", level: "N5" },
  { dict: "死ぬ", kana: "しぬ", romaji: "shinu", meaning: "ölmek", kind: "godan", level: "N5" },
  { dict: "書く", kana: "かく", romaji: "kaku", meaning: "yazmak", kind: "godan", level: "N5" },
  { dict: "聞く", kana: "きく", romaji: "kiku", meaning: "dinlemek, sormak", kind: "godan", level: "N5" },
  { dict: "泳ぐ", kana: "およぐ", romaji: "oyogu", meaning: "yüzmek", kind: "godan", level: "N5" },
  { dict: "話す", kana: "はなす", romaji: "hanasu", meaning: "konuşmak", kind: "godan", level: "N5" },
  { dict: "作る", kana: "つくる", romaji: "tsukuru", meaning: "yapmak, hazırlamak", kind: "godan", level: "N5" },
  { dict: "入る", kana: "はいる", romaji: "hairu", meaning: "içeri girmek", kind: "godan", level: "N5" },
  { dict: "帰る", kana: "かえる", romaji: "kaeru", meaning: "eve dönmek", kind: "godan", level: "N5" },
  { dict: "開ける", kana: "あける", romaji: "akeru", meaning: "açmak", kind: "ichidan", level: "N5" },
  { dict: "勉強する", kana: "べんきょうする", romaji: "benkyousuru", meaning: "ders çalışmak", kind: "suru", level: "N5" },

  // N4
  { dict: "急ぐ", kana: "いそぐ", romaji: "isogu", meaning: "acele etmek", kind: "godan", level: "N4" },
  { dict: "走る", kana: "はしる", romaji: "hashiru", meaning: "koşmak", kind: "godan", level: "N4" },
  { dict: "知る", kana: "しる", romaji: "shiru", meaning: "bilmek", kind: "godan", level: "N4" },
  { dict: "切る", kana: "きる", romaji: "kiru", meaning: "kesmek", kind: "godan", level: "N4" },
  { dict: "選ぶ", kana: "えらぶ", romaji: "erabu", meaning: "seçmek", kind: "godan", level: "N4" },
  { dict: "探す", kana: "さがす", romaji: "sagasu", meaning: "aramak", kind: "godan", level: "N4" },
  { dict: "持つ", kana: "もつ", romaji: "motsu", meaning: "taşımak, tutmak", kind: "godan", level: "N4" },
  { dict: "払う", kana: "はらう", romaji: "harau", meaning: "ödemek", kind: "godan", level: "N4" },
  { dict: "調べる", kana: "しらべる", romaji: "shiraberu", meaning: "araştırmak", kind: "ichidan", level: "N4" },
  { dict: "連絡する", kana: "れんらくする", romaji: "renrakusuru", meaning: "iletişime geçmek", kind: "suru", level: "N4" },
  { dict: "予約する", kana: "よやくする", romaji: "yoyakusuru", meaning: "rezervasyon yapmak", kind: "suru", level: "N4" },

  // N3
  { dict: "運ぶ", kana: "はこぶ", romaji: "hakobu", meaning: "taşımak, ulaştırmak", kind: "godan", level: "N3" },
  { dict: "直す", kana: "なおす", romaji: "naosu", meaning: "düzeltmek, tamir etmek", kind: "godan", level: "N3" },
  { dict: "届く", kana: "とどく", romaji: "todoku", meaning: "ulaşmak, varmak", kind: "godan", level: "N3" },
  { dict: "続ける", kana: "つづける", romaji: "tsuzukeru", meaning: "sürdürmek", kind: "ichidan", level: "N3" },
  { dict: "確認する", kana: "かくにんする", romaji: "kakuninsuru", meaning: "onaylamak, teyit etmek", kind: "suru", level: "N3" },

  // N2 & N1
  { dict: "防ぐ", kana: "ふせぐ", romaji: "fusegu", meaning: "önlemek", kind: "godan", level: "N2" },
  { dict: "担う", kana: "になう", romaji: "ninau", meaning: "üstlenmek", kind: "godan", level: "N2" },
  { dict: "省く", kana: "はぶく", romaji: "habuku", meaning: "çıkarmak, atlamak", kind: "godan", level: "N1" },
  { dict: "検討する", kana: "けんとうする", romaji: "kentousuru", meaning: "değerlendirmek", kind: "suru", level: "N1" },
];

type ParticleDrill = {
  id: string;
  level: JapaneseLevel;
  sentence: { text: string; furigana: string; romaji: string };
  answer: "は" | "が" | "を" | "に" | "で";
  translationTr: string;
  tipTr: string;
};

const ALL_PARTICLES: ("は" | "が" | "を" | "に" | "で")[] = [
  "は",
  "が",
  "を",
  "に",
  "で",
];

const PARTICLE_ROMAJI: Record<string, string> = {
  は: "wa",
  が: "ga",
  を: "o",
  に: "ni",
  で: "de",
};

export const jpParticleDrills: ParticleDrill[] = [
  {
    id: "jp-part-1",
    level: "N5",
    sentence: { text: "毎日パン___食べます。", furigana: "まいにちパン___たべます。", romaji: "Mainichi pan ___ tabemasu." },
    answer: "を",
    translationTr: "Her gün ekmek yerim.",
    tipTr: "を doğrudan nesneyi gösterir — Türkçedeki belirtme eki (-i) gibi: ekmeğ-i yemek.",
  },
  {
    id: "jp-part-2",
    level: "N5",
    sentence: { text: "駅___友達に会います。", furigana: "えき___ともだちにあいます。", romaji: "Eki ___ tomodachi ni aimasu." },
    answer: "で",
    translationTr: "İstasyonda arkadaşımla buluşacağım.",
    tipTr: "Bir eylemin gerçekleştiği yeri bildirirken で (-de/-da) kullanılır. に yalnızca bulunma veya varış içindir.",
  },
  {
    id: "jp-part-3",
    level: "N5",
    sentence: { text: "七時___家を出ます。", furigana: "しちじ___いえをでます。", romaji: "Shichiji ___ ie o demasu." },
    answer: "に",
    translationTr: "Saat yedide evden çıkarım.",
    tipTr: "Kesin saat ve tarih belirtirken に (-de/-da) kullanılır: 七時に = saat yedide.",
  },
  {
    id: "jp-part-4",
    level: "N5",
    sentence: { text: "私___学生です。", furigana: "わたし___がくせいです。", romaji: "Watashi ___ gakusei desu." },
    answer: "は",
    translationTr: "Ben öğrenciyim.",
    tipTr: "は (wa) cümlenin konusunu açar: “benden söz edersek, öğrenciyim”.",
  },
  {
    id: "jp-part-5",
    level: "N5",
    sentence: { text: "猫___好きです。", furigana: "ねこ___すきです。", romaji: "Neko ___ suki desu." },
    answer: "が",
    translationTr: "Kedileri severim.",
    tipTr: "好き (sevmek) ve 上手 (yetenekli) gibi sıfatlarda nesne を değil が alır!",
  },
  {
    id: "jp-part-6",
    level: "N5",
    sentence: { text: "電車___会社へ行きます。", furigana: "でんしゃ___かいしゃへいきます。", romaji: "Densha ___ kaisha e ikimasu." },
    answer: "で",
    translationTr: "Trenle şirkete gidiyorum.",
    tipTr: "Ulaşım aracı ve vasıta belirtirken で kullanılır — Türkçedeki “-le / ile” eki gibidir.",
  },
  {
    id: "jp-part-7",
    level: "N5",
    sentence: { text: "机の上に本___あります。", furigana: "つくえのうえにほん___あります。", romaji: "Tsukue no ue ni hon ___ arimasu." },
    answer: "が",
    translationTr: "Masanın üstünde kitap var.",
    tipTr: "Varlık bildiren あります / います fiilleriyle var olan şey が edatını alır.",
  },
  {
    id: "jp-part-8",
    level: "N5",
    sentence: { text: "公園___散歩します。", furigana: "こうえん___さんぽします。", romaji: "Kouen ___ sanpo shimasu." },
    answer: "を",
    translationTr: "Parkta yürüyüş yaparım.",
    tipTr: "散歩する (yürüyüş yapmak) ve 出る (çıkmak) gibi içinden geçilen yerlerde を kullanılır.",
  },
  {
    id: "jp-part-9",
    level: "N4",
    sentence: { text: "京都___住んでいます。", furigana: "きょうと___すんでいます。", romaji: "Kyouto ___ sunde imasu." },
    answer: "に",
    translationTr: "Kyoto’da yaşıyorum.",
    tipTr: "住む (yaşamak) bir durum fiili olduğu için yer eki olarak に (-de/-da) ister.",
  },
  {
    id: "jp-part-10",
    level: "N4",
    sentence: { text: "日本語___話すことができます。", furigana: "にほんご___はなすことができます。", romaji: "Nihongo ___ hanasu koto ga dekimasu." },
    answer: "を",
    translationTr: "Japonca konuşabilirim.",
    tipTr: "話します fiilinin nesnesi “Japonca” olduğu için を kullanılır.",
  },
  {
    id: "jp-part-11",
    level: "N4",
    sentence: { text: "窓___閉まっていません。", furigana: "まど___しまっていません。", romaji: "Mado ___ shimatte imasen." },
    answer: "が",
    translationTr: "Pencere kapalı değil.",
    tipTr: "閉まる (kapanmak) geçişsiz bir fiildir; öznesi を değil が alır!",
  },
  {
    id: "jp-part-12",
    level: "N4",
    sentence: { text: "会議室___資料を配りました。", furigana: "かいぎしつ___しりょうをくばりました。", romaji: "Kaigishitsu ___ shiryou o kubarimashita." },
    answer: "で",
    translationTr: "Toplantı odasında belgeleri dağıttım.",
    tipTr: "Dağıtma eylemi toplantı odasında gerçekleştiği için で (-de/-da) seçilir.",
  },
  {
    id: "jp-part-13",
    level: "N4",
    sentence: { text: "友達___プレゼントをもらいました。", furigana: "ともだち___プレゼントをもらいました。", romaji: "Tomodachi ___ purezento o moraimashita." },
    answer: "に",
    translationTr: "Arkadaşımdan hediye aldım.",
    tipTr: "もらう (almak) fiilinde verici kişi に (-den/-dan) ile işaretlenir.",
  },
  {
    id: "jp-part-14",
    level: "N3",
    sentence: { text: "彼は説明___分かりやすい。", furigana: "かれはせつめい___わかりやすい。", romaji: "Kare wa setsumei ___ wakariyasui." },
    answer: "が",
    translationTr: "Onun açıklaması anlaşılır.",
    tipTr: "は büyük konuyu (o), が ise anlatılan özelliği (açıklaması) öne çıkarır.",
  },
  {
    id: "jp-part-15",
    level: "N3",
    sentence: { text: "雨___中止になりました。", furigana: "あめ___ちゅうしになりました。", romaji: "Ame ___ chuushi ni narimashita." },
    answer: "で",
    translationTr: "Yağmur yüzünden iptal oldu.",
    tipTr: "で neden/sebep de bildirir — Türkçedeki “yağmurdan dolayı” anlamını verir.",
  },
  {
    id: "jp-part-16",
    level: "N3",
    sentence: { text: "来月___引っ越す予定です。", furigana: "らいげつ___ひっこすよていです。", romaji: "Raigetsu ___ hikkosu yotei desu." },
    answer: "に",
    translationTr: "Gelecek ay taşınmayı planlıyorum.",
    tipTr: "Belirli bir zamana odaklanan hareketlerde に zaman noktasını netleştirir.",
  },
  {
    id: "jp-part-17",
    level: "N2",
    sentence: { text: "予算___見直す必要があります。", furigana: "よさん___みなおすひつようがあります。", romaji: "Yosan ___ minaosu hitsuyou ga arimasu." },
    answer: "を",
    translationTr: "Bütçeyi gözden geçirmemiz gerekiyor.",
    tipTr: "見直す (gözden geçirmek) geçişli bir fiildir; nesnesi を (-i) alır.",
  },
  {
    id: "jp-part-18",
    level: "N2",
    sentence: { text: "新製品___話題を集めています。", furigana: "しんせいひん___わだいをあつめています。", romaji: "Shinseihin ___ wadai o atsumete imasu." },
    answer: "が",
    translationTr: "Yeni ürün ilgi topluyor.",
    tipTr: "Haber ve yeni bilgi verirken özne が ile vurgulanır.",
  },
  {
    id: "jp-part-19",
    level: "N1",
    sentence: { text: "議論___結論が出ないまま終わった。", furigana: "ぎろん___けつろんがでないままおわった。", romaji: "Giron ___ ketsuron ga denai mama owatta." },
    answer: "は",
    translationTr: "Tartışma bir sonuca varamadan sona erdi.",
    tipTr: "は genel çerçeve konuyu (“tartışmaya gelince”) kurar; iç cümledeki özne が olur.",
  },
  {
    id: "jp-part-20",
    level: "N1",
    sentence: { text: "会議___決まった方針を実行する。", furigana: "かいぎ___きまったほうしんをじっこうする。", romaji: "Kaigi ___ kimatta houshin o jikkou suru." },
    answer: "で",
    translationTr: "Toplantıda kararlaştırılan politikayı uygulayacağız.",
    tipTr: "Kararın alındığı ortam/toplantı eylem alanıdır, bu yüzden で kullanılır.",
  },
  {
    id: "jp-part-21",
    level: "N5",
    sentence: { text: "カフェ___コーヒーを飲みます。", furigana: "カフェ___コーヒーをのみます。", romaji: "Kafe ___ kōhī o nomimasu." },
    answer: "で",
    translationTr: "Kafede kahve içerim.",
    tipTr: "İçmek aktif bir eylem olduğu için gerçekleştiği yer で edatıyla gösterilir.",
  },
  {
    id: "jp-part-22",
    level: "N5",
    sentence: { text: "朝___りんごを食べます。", furigana: "あさ___りんごをたべます。", romaji: "Asa ___ ringo o tabemasu." },
    answer: "は",
    translationTr: "Sabahları elma yerim.",
    tipTr: "は (wa) zaman sözcüğünü öne çıkarıp “sabaha gelince” vurgusu katar.",
  },
];

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const LEVEL_ORDER: JapaneseLevel[] = ["N5", "N4", "N3", "N2", "N1"];

function allowedJpLevels(activeLevel: string, allLevels: boolean): Set<JapaneseLevel> {
  if (allLevels) return new Set(LEVEL_ORDER);
  const effective = (
    LEVEL_ORDER.includes(activeLevel as JapaneseLevel) ? activeLevel : "N5"
  ) as JapaneseLevel;
  const maxIdx = LEVEL_ORDER.indexOf(effective);
  return new Set(LEVEL_ORDER.slice(0, maxIdx + 1));
}

function buildVerbDistractors(
  verb: VerbEntry,
  targetForm: ConjugationForm,
  correct: ConjugatedForm,
): { text: string; furigana: string; romaji: string }[] {
  const pool: { text: string; furigana: string; romaji: string }[] = [];
  const seen = new Set<string>([correct.text]);
  const push = (opt: { text: string; furigana: string; romaji: string }) => {
    if (!opt.text || seen.has(opt.text)) return;
    seen.add(opt.text);
    pool.push(opt);
  };

  // Add other forms of the same verb as natural confusers
  for (const f of ["masu", "te", "nai", "ta"] as ConjugationForm[]) {
    if (f === targetForm) continue;
    const alt = conjugateVerb(verb, f);
    push({ text: alt.text, furigana: alt.furigana, romaji: alt.romaji });
  }

  // Add classic learner-mistake distractors for the target form
  const ending = verb.kana.slice(-1);
  const stemText = verb.dict.slice(0, -1);
  const stemKana = verb.kana.slice(0, -1);
  const stemRomaji = stripRomajiEnding(verb.romaji);
  if (verb.kind === "godan" && targetForm === "te") {
    push({ text: stemText + "て", furigana: stemKana + "て", romaji: stemRomaji + "te" });
    push({ text: stemText + "って", furigana: stemKana + "って", romaji: stemRomaji + "tte" });
    push({ text: stemText + "いて", furigana: stemKana + "いて", romaji: stemRomaji + "ite" });
    push({ text: stemText + "んで", furigana: stemKana + "んで", romaji: stemRomaji + "nde" });
  } else if (verb.kind === "godan" && targetForm === "ta") {
    push({ text: stemText + "た", furigana: stemKana + "た", romaji: stemRomaji + "ta" });
    push({ text: stemText + "った", furigana: stemKana + "った", romaji: stemRomaji + "tta" });
    push({ text: stemText + "いた", furigana: stemKana + "いた", romaji: stemRomaji + "ita" });
  } else if (verb.kind === "godan" && targetForm === "nai" && ending === "う") {
    push({ text: stemText + "あない", furigana: stemKana + "あない", romaji: stemRomaji + "anai" });
  } else if (verb.kind === "kuru" && targetForm === "nai") {
    push({ text: "きない", furigana: "きない", romaji: "kinai" });
    push({ text: "くらない", furigana: "くらない", romaji: "kuranai" });
  } else if (verb.kind === "ichidan") {
    push({ text: stemText + "って", furigana: stemKana + "って", romaji: stemRomaji + "tte" });
    push({ text: stemText + "らない", furigana: stemKana + "らない", romaji: stemRomaji + "ranai" });
  }

  return shuffle(pool).slice(0, 3);
}

export function buildJapaneseReflexQuestions(
  activeLevel: string,
  focus: "all" | "conjugation" | "particles" = "all",
  count = 10,
  allLevels = false,
): ReflexQuestion[] {
  const allowed = allowedJpLevels(activeLevel, allLevels);
  const verbPool = jpVerbs.filter((v) => allowed.has(v.level));
  const particlePool = jpParticleDrills.filter((p) => allowed.has(p.level));

  const conjQuestions: ReflexQuestion[] = shuffle(verbPool).map((verb, idx) => {
    const forms: ConjugationForm[] = ["masu", "te", "nai", "ta"];
    const form = forms[idx % forms.length];
    const conjugated = conjugateVerb(verb, form);
    const distractors = buildVerbDistractors(verb, form, conjugated);
    const allOpts = shuffle([
      {
        text: conjugated.text,
        furigana: conjugated.furigana,
        romaji: conjugated.romaji,
      },
      ...distractors,
    ]);
    return {
      id: `jp-conj-${verb.dict}-${form}-${idx}`,
      level: verb.level,
      verbDict: verb.dict,
      category: "conjugation",
      badge: `Çekim · ${formLabels[form].short}`,
      promptTr: `${verb.meaning} → ${formLabels[form].full}?`,
      sentence: {
        text: `${verb.dict} → ___`,
        furigana: `${verb.kana} → ___`,
        romaji: `${verb.romaji} → ___`,
      },
      options: allOpts,
      answer: allOpts.findIndex((o) => o.text === conjugated.text),
      tipTr: conjugated.tipTr,
      audioText: conjugated.text,
      translationTr: `${verb.dict} (${verb.meaning}) → ${conjugated.text}`,
    };
  });

  const particleQuestions: ReflexQuestion[] = shuffle(particlePool).map((p) => {
    const others = shuffle(ALL_PARTICLES.filter((x) => x !== p.answer)).slice(
      0,
      3,
    );
    const allOpts = shuffle([p.answer, ...others]).map((particle) => ({
      text: particle,
      furigana: particle,
      romaji: PARTICLE_ROMAJI[particle],
    }));
    return {
      id: p.id,
      level: p.level,
      category: "particles",
      badge: "Edat Refleksi",
      promptTr: `Doğru edatı seç: “${p.translationTr}”`,
      sentence: p.sentence,
      options: allOpts,
      answer: allOpts.findIndex((o) => o.text === p.answer),
      tipTr: p.tipTr,
      audioText: p.sentence.text.replace("___", p.answer),
      translationTr: p.translationTr,
    };
  });

  if (focus === "conjugation") return conjQuestions.slice(0, count);
  if (focus === "particles") return particleQuestions.slice(0, count);

  const mixed: ReflexQuestion[] = [];
  const max = Math.max(conjQuestions.length, particleQuestions.length);
  for (let i = 0; i < max && mixed.length < count; i++) {
    if (conjQuestions[i]) mixed.push(conjQuestions[i]);
    if (mixed.length < count && particleQuestions[i])
      mixed.push(particleQuestions[i]);
  }
  return mixed;
}
