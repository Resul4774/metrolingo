export type KanaTeachChar = {
  kana: string;
  romaji: string;
  tipTr: string;
  /** Optional single-character base for stroke/trace practice (defaults to kana). */
  traceable?: boolean;
};

export type KanaReadWord = {
  kana: string;
  romaji: string;
  meaningTr: string;
  /** Exact sequence of taught tokens making up this word (for strict validation). */
  tokens: string[];
};

export type KanaRowLesson = {
  id: string;
  unitIndex: number;
  script: "hiragana" | "katakana";
  title: string;
  shortLabel: string;
  subtitle: string;
  /** Mini-batches of 2–3 characters taught and immediately practiced together. */
  batches: KanaTeachChar[][];
  /** 3–4 real Japanese words composed STRICTLY from characters taught up to this lesson. */
  words: KanaReadWord[];
};

export type KanaUnitMeta = {
  title: string;
  subtitle: string;
};

export const KANA_UNITS: KanaUnitMeta[] = [
  {
    title: "Hiragana · Temel Sesler",
    subtitle: "İlk 25 harf: sesli harflerden な satırına",
  },
  {
    title: "Hiragana · Akıcı Okuma",
    subtitle: "Kalan 21 harfle tüm temel Hiragana alfabesi",
  },
  {
    title: "Yumuşak & Birleşik Sesler",
    subtitle: "Dakuten (゛), Handakuten (゜) ve küçük ゃ・ゅ・ょ",
  },
  {
    title: "Katakana · İlk Adımlar",
    subtitle: "Yabancı kökenli kelimeler için ilk 25 Katakana harfi",
  },
  {
    title: "Katakana · Tamamlama & Sınav",
    subtitle: "Tuzak çiftler (シ/ツ · ソ/ン), yumuşak sesler ve Kilit Açan Sınav",
  },
];

export const KANA_ROW_LESSONS: KanaRowLesson[] = [
  // ===================== UNIT 0: HIRAGANA 1–5 =====================
  {
    id: "hiragana-a",
    unitIndex: 0,
    script: "hiragana",
    title: "Hiragana 1 · あ・い・う・え・お",
    shortLabel: "あ・い・う・え・お",
    subtitle: "Japoncanın 5 temel ünlüsü",
    batches: [
      [
        {
          kana: "あ",
          romaji: "a",
          tipTr:
            "Kısa ve net bir “a” sesi. Tepesindeki haçın altında yuvarlak bir “a” harfi saklı gibi düşün.",
        },
        {
          kana: "い",
          romaji: "i",
          tipTr:
            "Kısa “i” sesi. Yan yana duran iki küçük çizgiyi “iki” kelimesinin “i”si olarak hatırla.",
        },
        {
          kana: "う",
          romaji: "u",
          tipTr:
            "Türkçedeki “u” gibi ama dudaklarını fazla yuvarlama. Üstte şapkası olan eğik bir “U”ya benzer.",
        },
      ],
      [
        {
          kana: "え",
          romaji: "e",
          tipTr:
            "Kısa “e” sesi. Egzotik bir kuş veya hareketli bir “E” figürü gibi zihninde canlandır.",
        },
        {
          kana: "お",
          romaji: "o",
          tipTr:
            "Kısa “o” sesi. Altındaki halka büyük bir “O” çizer, sağ üstte de tek bir noktası vardır.",
        },
      ],
    ],
    words: [
      { kana: "あい", romaji: "ai", meaningTr: "sevgi, aşk", tokens: ["あ", "い"] },
      { kana: "いえ", romaji: "ie", meaningTr: "ev", tokens: ["い", "え"] },
      { kana: "うえ", romaji: "ue", meaningTr: "üst, yukarı", tokens: ["う", "え"] },
      { kana: "あお", romaji: "ao", meaningTr: "mavi", tokens: ["あ", "お"] },
    ],
  },
  {
    id: "hiragana-ka",
    unitIndex: 0,
    script: "hiragana",
    title: "Hiragana 2 · か・き・く・け・こ",
    shortLabel: "か・き・く・け・こ",
    subtitle: "K satırı ve ilk istasyon kelimesi",
    batches: [
      [
        {
          kana: "か",
          romaji: "ka",
          tipTr:
            "“Ka” sesi. Bir kılıcın kağıdı kesmesi gibi görünür; sağ üstte küçük bir çizgi eşlik eder.",
        },
        {
          kana: "き",
          romaji: "ki",
          tipTr:
            "“Ki” sesi. İngilizce “key” (anahtar) gibi: üstte iki yatay diş, altta eğri sapı vardır.",
        },
        {
          kana: "く",
          romaji: "ku",
          tipTr:
            "“Ku” sesi (dudaklar rahat). Kuşun açık gagası gibi “<” şeklindedir — “kuş”un “ku”su!",
        },
      ],
      [
        {
          kana: "け",
          romaji: "ke",
          tipTr:
            "“Ke” sesi. Soldaki dik çizgiyle sağdaki çapraz birleşir; açık bir kapı “ke”narını andırır.",
        },
        {
          kana: "こ",
          romaji: "ko",
          tipTr:
            "“Ko” sesi. Üst üste iki yatay çizgi — bir “ko”linin üst ve alt kapağı gibi!",
        },
      ],
    ],
    words: [
      { kana: "えき", romaji: "eki", meaningTr: "istasyon", tokens: ["え", "き"] },
      { kana: "あか", romaji: "aka", meaningTr: "kırmızı", tokens: ["あ", "か"] },
      { kana: "いけ", romaji: "ike", meaningTr: "gölet", tokens: ["い", "け"] },
      { kana: "こえ", romaji: "koe", meaningTr: "ses", tokens: ["こ", "え"] },
    ],
  },
  {
    id: "hiragana-sa",
    unitIndex: 0,
    script: "hiragana",
    title: "Hiragana 3 · さ・し・す・せ・そ",
    shortLabel: "さ・し・す・せ・そ",
    subtitle: "S satırı ve “şi” (し) kuralı",
    batches: [
      [
        {
          kana: "さ",
          romaji: "sa",
          tipTr:
            "“Sa” sesi. き (ki) harfine benzer ama üstte sadece tek yatay çizgi vardır.",
        },
        {
          kana: "し",
          romaji: "shi",
          tipTr:
            "Dikkat: “si” değil, “şi” okunur! Uzun bir şemsiye sapı gibi kıvrılır — “şi” şemsiye!",
        },
        {
          kana: "す",
          romaji: "su",
          tipTr:
            "“Su” sesi (dudaklar gevşek). Ortadaki küçük halka dönen bir su girdabını andırır.",
        },
      ],
      [
        {
          kana: "せ",
          romaji: "se",
          tipTr:
            "“Se” sesi. İki direğin üstünden geçen yatay çubuk; “se”pet veya koltuk gibi oturaklıdır.",
        },
        {
          kana: "そ",
          romaji: "so",
          tipTr:
            "“So” sesi. Tek harekette zikzak çizip alta kıvrılır — “so”l kıvrımlı bir yol gibi.",
        },
      ],
    ],
    words: [
      { kana: "かさ", romaji: "kasa", meaningTr: "şemsiye", tokens: ["か", "さ"] },
      { kana: "すし", romaji: "sushi", meaningTr: "suşi", tokens: ["す", "し"] },
      { kana: "しお", romaji: "shio", meaningTr: "tuz", tokens: ["し", "お"] },
      { kana: "けさ", romaji: "kesa", meaningTr: "bu sabah", tokens: ["け", "さ"] },
    ],
  },
  {
    id: "hiragana-ta",
    unitIndex: 0,
    script: "hiragana",
    title: "Hiragana 4 · た・ち・つ・て・と",
    shortLabel: "た・ち・つ・て・と",
    subtitle: "T satırı ve “çi” (ち) · “tsu” (つ)",
    batches: [
      [
        {
          kana: "た",
          romaji: "ta",
          tipTr:
            "“Ta” sesi. Soldaki kısım tam bir “t” harfi, sağdaki kısım da “こ”ya benzer — “ta”yı hemen tanırsın!",
        },
        {
          kana: "ち",
          romaji: "chi",
          tipTr:
            "Dikkat: “ti” değil, “çi” okunur! 5 rakamına çok benzer — “5 çi”çek gibi aklında tut.",
        },
        {
          kana: "つ",
          romaji: "tsu",
          tipTr:
            "“T” ve “su” sesini tek nefeste söyle: “tsu”. Dev bir tsunami dalgası gibi kıvrılır!",
        },
      ],
      [
        {
          kana: "て",
          romaji: "te",
          tipTr:
            "“Te” sesi. Tek bir yatay çizgi ve alt kavis — tek parmaklı bir “te”rs C gibi.",
        },
        {
          kana: "と",
          romaji: "to",
          tipTr:
            "“To” sesi. Ayak başparmağına saplanmış minik bir diken gibi; “to”puktan hatırla.",
        },
      ],
    ],
    words: [
      { kana: "くつ", romaji: "kutsu", meaningTr: "ayakkabı", tokens: ["く", "つ"] },
      { kana: "つき", romaji: "tsuki", meaningTr: "ay", tokens: ["つ", "き"] },
      { kana: "した", romaji: "shita", meaningTr: "alt, aşağı", tokens: ["し", "た"] },
      { kana: "おと", romaji: "oto", meaningTr: "ses, gürültü", tokens: ["お", "と"] },
    ],
  },
  {
    id: "hiragana-na",
    unitIndex: 0,
    script: "hiragana",
    title: "Hiragana 5 · な・に・ぬ・ね・の",
    shortLabel: "な・に・ぬ・ね・の",
    subtitle: "N satırı ve çok kullanılan の edatı",
    batches: [
      [
        {
          kana: "な",
          romaji: "na",
          tipTr:
            "“Na” sesi. Sol üstte küçük bir haç, sağ altta kıvrımlı bir düğüm vardır.",
        },
        {
          kana: "に",
          romaji: "ni",
          tipTr:
            "“Ni” sesi. Sol çizgi ve sağda küçük bir こ — Japoncada “-e / -de” edatı olarak sıkça karşına çıkar.",
        },
        {
          kana: "ぬ",
          romaji: "nu",
          tipTr:
            "“Nu” sesi. Kıvrılarak sonunda küçük bir kuyruk düğümü yapar — erişte (noodle) düğümü gibi!",
        },
      ],
      [
        {
          kana: "ね",
          romaji: "ne",
          tipTr:
            "“Ne” sesi. Dik bir direğe sarılmış kedi (neko) kuyruğu gibi sonunda küçük bir ilmek atar.",
        },
        {
          kana: "の",
          romaji: "no",
          tipTr:
            "“No” sesi. Tek hareketle çizilen yuvarlak spiral — “yasak (NO)” levhasının çizgisi gibi!",
        },
      ],
    ],
    words: [
      { kana: "いぬ", romaji: "inu", meaningTr: "köpek", tokens: ["い", "ぬ"] },
      { kana: "ねこ", romaji: "neko", meaningTr: "kedi", tokens: ["ね", "こ"] },
      { kana: "さかな", romaji: "sakana", meaningTr: "balık", tokens: ["さ", "か", "な"] },
      { kana: "なつ", romaji: "natsu", meaningTr: "yaz mevsimi", tokens: ["な", "つ"] },
    ],
  },

  // ===================== UNIT 1: HIRAGANA 6–10 =====================
  {
    id: "hiragana-ha",
    unitIndex: 1,
    script: "hiragana",
    title: "Hiragana 6 · は・ひ・ふ・へ・ほ",
    shortLabel: "は・ひ・ふ・へ・ほ",
    subtitle: "H satırı ve yumuşak “fu” (ふ)",
    batches: [
      [
        {
          kana: "は",
          romaji: "ha",
          tipTr:
            "“Ha” sesi (konu edatı olduğunda “wa” okunur). Sol direğin yanında küçük bir “H” + düğüm durur.",
        },
        {
          kana: "ひ",
          romaji: "hi",
          tipTr:
            "“Hi” sesi. Genişçe gülen bir ağız gibi — “hihi!” diye gülerken hatırla.",
        },
        {
          kana: "ふ",
          romaji: "fu",
          tipTr:
            "Dudaklarını dişine değdirmeden hafifçe üfle: “fu” ile “hu” arası! Fuji Dağı silüetine benzer.",
        },
      ],
      [
        {
          kana: "へ",
          romaji: "he",
          tipTr:
            "“He” sesi. Çatı gibi basit bir tepe — Hiragana ve Katakana hâli neredeyse aynıdır!",
        },
        {
          kana: "ほ",
          romaji: "ho",
          tipTr:
            "“Ho” sesi. は harfine çok benzer ama sağ üstte tek değil, İKİ yatay çizgi vardır.",
        },
      ],
    ],
    words: [
      { kana: "はな", romaji: "hana", meaningTr: "çiçek", tokens: ["は", "な"] },
      { kana: "ひと", romaji: "hito", meaningTr: "insan", tokens: ["ひ", "と"] },
      { kana: "ふね", romaji: "fune", meaningTr: "gemi", tokens: ["ふ", "ね"] },
      { kana: "ほし", romaji: "hoshi", meaningTr: "yıldız", tokens: ["ほ", "し"] },
    ],
  },
  {
    id: "hiragana-ma",
    unitIndex: 1,
    script: "hiragana",
    title: "Hiragana 7 · ま・み・む・め・も",
    shortLabel: "ま・み・む・め・も",
    subtitle: "M satırı ve gündelik kelimeler",
    batches: [
      [
        {
          kana: "ま",
          romaji: "ma",
          tipTr:
            "“Ma” sesi. İki yatay çizginin ortasından geçip altta düğüm atar — yelkenli “ma”stı (direği) gibi.",
        },
        {
          kana: "み",
          romaji: "mi",
          tipTr:
            "“Mi” sesi. El yazısı “21” rakamına benzer; zarif kıvrımıyla hemen seçilir.",
        },
        {
          kana: "む",
          romaji: "mu",
          tipTr:
            "“Mu” sesi. Sağ üstteki nokta ve kıvrık boynuzla “möö” diyen sevimli bir ineği andırır.",
        },
      ],
      [
        {
          kana: "め",
          romaji: "me",
          tipTr:
            "“Me” sesi. ぬ (nu) harfine benzer ama sonunda düğümü YOKTUR — Japoncada “göz” demektir!",
        },
        {
          kana: "も",
          romaji: "mo",
          tipTr:
            "“Mo” sesi. Olta kancasına takılmış iki solucan gibi — “daha fazla (mo)” tutmak için!",
        },
      ],
    ],
    words: [
      { kana: "あめ", romaji: "ame", meaningTr: "yağmur", tokens: ["あ", "め"] },
      { kana: "うみ", romaji: "umi", meaningTr: "deniz", tokens: ["う", "み"] },
      { kana: "まち", romaji: "machi", meaningTr: "kasaba, şehir", tokens: ["ま", "ち"] },
      { kana: "むし", romaji: "mushi", meaningTr: "böcek", tokens: ["む", "し"] },
    ],
  },
  {
    id: "hiragana-ya",
    unitIndex: 1,
    script: "hiragana",
    title: "Hiragana 8 · や・ゆ・よ",
    shortLabel: "や・ゆ・よ",
    subtitle: "3 harflik Y satırı",
    batches: [
      [
        {
          kana: "や",
          romaji: "ya",
          tipTr:
            "“Ya” sesi. Hızlıca çizilen bir “ya”k boynuzu veya rüzgârda açılan yelken gibi düşün.",
        },
        {
          kana: "ゆ",
          romaji: "yu",
          tipTr:
            "“Yu” sesi. Suda “yü”zen bir balığa benzer — Japon kaplıcalarında (onsen) hep bu harfi görürsün!",
        },
        {
          kana: "よ",
          romaji: "yo",
          tipTr:
            "“Yo” sesi. Sağda küçük bir çıkıntı, altta yuvarlak ilmek — “yo-yo” oyuncağı gibi sallanır.",
        },
      ],
    ],
    words: [
      { kana: "やま", romaji: "yama", meaningTr: "dağ", tokens: ["や", "ま"] },
      { kana: "ゆき", romaji: "yuki", meaningTr: "kar", tokens: ["ゆ", "き"] },
      { kana: "へや", romaji: "heya", meaningTr: "oda", tokens: ["へ", "や"] },
      { kana: "やすみ", romaji: "yasumi", meaningTr: "tatil, mola", tokens: ["や", "す", "み"] },
    ],
  },
  {
    id: "hiragana-ra",
    unitIndex: 1,
    script: "hiragana",
    title: "Hiragana 9 · ら・り・る・れ・ろ",
    shortLabel: "ら・り・る・れ・ろ",
    subtitle: "R satırı — dilin tek dokunuşu",
    batches: [
      [
        {
          kana: "ら",
          romaji: "ra",
          tipTr:
            "“Ra” sesi: dilini damağına bir kez hafifçe dokundur (r ile l arası). 5 rakamına benzer.",
        },
        {
          kana: "り",
          romaji: "ri",
          tipTr:
            "“Ri” sesi. Yan yana iki dikey çizgi — い harfinden daha uzun ve diktir.",
        },
        {
          kana: "る",
          romaji: "ru",
          tipTr:
            "“Ru” sesi. 3 rakamı gibi başlayıp sonunda küçük bir “ru”bi (yakut) halkası yapar!",
        },
      ],
      [
        {
          kana: "れ",
          romaji: "re",
          tipTr:
            "“Re” sesi. ね (ne) harfine benzer ama sonunda düğüm yapmaz, dışarı doğru fırlar.",
        },
        {
          kana: "ろ",
          romaji: "ro",
          tipTr:
            "“Ro” sesi. る (ru) harfinin halkasız hâli — sade bir 3 rakamı gibi hatırla!",
        },
      ],
    ],
    words: [
      { kana: "そら", romaji: "sora", meaningTr: "gökyüzü", tokens: ["そ", "ら"] },
      { kana: "とり", romaji: "tori", meaningTr: "kuş", tokens: ["と", "り"] },
      { kana: "よる", romaji: "yoru", meaningTr: "gece", tokens: ["よ", "る"] },
      { kana: "もり", romaji: "mori", meaningTr: "orman", tokens: ["も", "り"] },
    ],
  },
  {
    id: "hiragana-wa",
    unitIndex: 1,
    script: "hiragana",
    title: "Hiragana 10 · わ・を・ん",
    shortLabel: "わ・を・ん",
    subtitle: "Son 3 harf ve tüm Hiragana tamam!",
    batches: [
      [
        {
          kana: "わ",
          romaji: "wa",
          tipTr:
            "“Wa” sesi. れ (re) harfine benzer ama sağ ucu içeri doğru yuvarlakça kapanır.",
        },
        {
          kana: "を",
          romaji: "wo",
          tipTr:
            "Klavyede “wo” yazılır ama cümlede nesne edatı olarak yumuşak “o” okunur (Türkçedeki -i eki!).",
        },
        {
          kana: "ん",
          romaji: "n",
          tipTr:
            "Tek başına ünsüz olan geniz “n” sesi! El yazısı küçük “h” veya “n” harfine çok benzer.",
        },
      ],
    ],
    words: [
      { kana: "わたし", romaji: "watashi", meaningTr: "ben", tokens: ["わ", "た", "し"] },
      { kana: "ほん", romaji: "hon", meaningTr: "kitap", tokens: ["ほ", "ん"] },
      { kana: "にほん", romaji: "nihon", meaningTr: "Japonya", tokens: ["に", "ほ", "ん"] },
      { kana: "てんき", romaji: "tenki", meaningTr: "hava durumu", tokens: ["て", "ん", "き"] },
    ],
  },

  // ===================== UNIT 2: DAKUTEN & COMPOUNDS =====================
  {
    id: "hiragana-dakuten-ga",
    unitIndex: 2,
    script: "hiragana",
    title: "Dakuten 1 · が・ぎ・ぐ・げ・ご",
    shortLabel: "が・ぎ・ぐ・げ・ご",
    subtitle: "İki küçük çizgi (゛) K sesini G yapar!",
    batches: [
      [
        {
          kana: "が",
          romaji: "ga",
          tipTr: "か (ka) + ゛ (dakuten) = が (ga). K sesi yumuşayıp G olur!",
        },
        {
          kana: "ぎ",
          romaji: "gi",
          tipTr: "き (ki) + ゛ = ぎ (gi). Kısacık ve net “gi” sesi.",
        },
        {
          kana: "ぐ",
          romaji: "gu",
          tipTr: "く (ku) + ゛ = ぐ (gu). Dudaklarını yuvarlamadan “gu”.",
        },
      ],
      [
        {
          kana: "げ",
          romaji: "ge",
          tipTr: "け (ke) + ゛ = げ (ge). Yumuşak “ge” sesi.",
        },
        {
          kana: "ご",
          romaji: "go",
          tipTr: "こ (ko) + ゛ = ご (go). 日本語 (nihongo) kelimesinin sonundaki “go”!",
        },
      ],
    ],
    words: [
      { kana: "かぎ", romaji: "kagi", meaningTr: "anahtar", tokens: ["か", "ぎ"] },
      { kana: "えいが", romaji: "eiga", meaningTr: "film", tokens: ["え", "い", "が"] },
      { kana: "りんご", romaji: "ringo", meaningTr: "elma", tokens: ["り", "ん", "ご"] },
      { kana: "ごご", romaji: "gogo", meaningTr: "öğleden sonra", tokens: ["ご", "ご"] },
    ],
  },
  {
    id: "hiragana-dakuten-za-da",
    unitIndex: 2,
    script: "hiragana",
    title: "Dakuten 2 · ざ行 & だ行",
    shortLabel: "ざ・じ・ず & だ・で・ど",
    subtitle: "S → Z ve T → D dönüşümleri",
    batches: [
      [
        {
          kana: "ざ",
          romaji: "za",
          tipTr: "さ (sa) + ゛ = ざ (za). S satırı iki nokta alınca Z olur!",
        },
        {
          kana: "じ",
          romaji: "ji",
          tipTr: "し (shi) + ゛ = じ (ji). Türkçedeki “ci” gibi okunur (örn. saat: じ).",
        },
        {
          kana: "ず",
          romaji: "zu",
          tipTr: "す (su) + ゛ = ず (zu). みず (su) ve ちず (harita) kelimelerinde çok geçer!",
        },
      ],
      [
        {
          kana: "ぜ",
          romaji: "ze",
          tipTr: "せ (se) + ゛ = ぜ (ze). かぜ (rüzgar) kelimesinden hatırla.",
        },
        {
          kana: "ぞ",
          romaji: "zo",
          tipTr: "そ (so) + ゛ = ぞ (zo). どうぞ (buyurun) kelimesindeki “zo”!",
        },
      ],
      [
        {
          kana: "だ",
          romaji: "da",
          tipTr: "た (ta) + ゛ = だ (da). T satırı iki nokta alınca D olur!",
        },
        {
          kana: "で",
          romaji: "de",
          tipTr: "て (te) + ゛ = で (de). Japoncada “-de / ile” edatıdır — tıpkı Türkçedeki gibi!",
        },
        {
          kana: "ど",
          romaji: "do",
          tipTr: "と (to) + ゛ = ど (do). どこ (nerede?) sorusunun başlangıcı!",
        },
      ],
    ],
    words: [
      { kana: "みず", romaji: "mizu", meaningTr: "su", tokens: ["み", "ず"] },
      { kana: "ちず", romaji: "chizu", meaningTr: "harita", tokens: ["ち", "ず"] },
      { kana: "かぜ", romaji: "kaze", meaningTr: "rüzgar", tokens: ["か", "ぜ"] },
      { kana: "でんわ", romaji: "denwa", meaningTr: "telefon", tokens: ["で", "ん", "わ"] },
    ],
  },
  {
    id: "hiragana-dakuten-ba-pa",
    unitIndex: 2,
    script: "hiragana",
    title: "Dakuten 3 · ば行 (B) & ぱ行 (P)",
    shortLabel: "ば・び・ぶ & ぱ・ぴ・ぷ",
    subtitle: "İki çizgi (゛) B yapar, küçük daire (゜) P yapar!",
    batches: [
      [
        {
          kana: "ば",
          romaji: "ba",
          tipTr: "は (ha) + ゛ = ば (ba). H satırı iki nokta alınca B sesine döner.",
        },
        {
          kana: "べ",
          romaji: "be",
          tipTr: "へ (he) + ゛ = べ (be). たべもの (yiyecek) kelimesinden hemen tanırsın.",
        },
        {
          kana: "ぼ",
          romaji: "bo",
          tipTr: "ほ (ho) + ゛ = ぼ (bo). Yumuşak “bo” sesi.",
        },
      ],
      [
        {
          kana: "ぱ",
          romaji: "pa",
          tipTr: "は (ha) + ゜ (küçük daire) = ぱ (pa). Küçük yuvarlak daire (handakuten) daima P sesi verir!",
        },
        {
          kana: "ぴ",
          romaji: "pi",
          tipTr: "ひ (hi) + ゜ = ぴ (pi). えんぴつ (kurşun kalem) içinde geçer.",
        },
        {
          kana: "ぽ",
          romaji: "po",
          tipTr: "ほ (ho) + ゜ = ぽ (po). さんぽ (yürüyüş) kelimesinin son hecesi!",
        },
      ],
    ],
    words: [
      { kana: "かばん", romaji: "kaban", meaningTr: "çanta", tokens: ["か", "ば", "ん"] },
      { kana: "たべもの", romaji: "tabemono", meaningTr: "yiyecek", tokens: ["た", "べ", "も", "の"] },
      { kana: "さんぽ", romaji: "sanpo", meaningTr: "yürüyüş", tokens: ["さ", "ん", "ぽ"] },
      { kana: "えんぴつ", romaji: "enpitsu", meaningTr: "kurşun kalem", tokens: ["え", "ん", "ぴ", "つ"] },
    ],
  },
  {
    id: "hiragana-youon",
    unitIndex: 2,
    script: "hiragana",
    title: "Birleşik Sesler · きゃ・しゃ・ちゃ",
    shortLabel: "きゃ・しゃ・ちゃ",
    subtitle: "Küçük ゃ・ゅ・ょ iki sesi tek hecede birleştirir",
    batches: [
      [
        {
          kana: "きゃ",
          romaji: "kya",
          tipTr: "き + küçük ゃ = “kya” (tek hece, “ki-ya” değil!).",
          traceable: false,
        },
        {
          kana: "きゅ",
          romaji: "kyu",
          tipTr: "き + küçük ゅ = “kyu” (örn. きゅう = 9).",
          traceable: false,
        },
        {
          kana: "きょ",
          romaji: "kyo",
          tipTr: "き + küçük ょ = “kyo” (örn. きょう = bugün, 東京 = Tokyo!).",
          traceable: false,
        },
      ],
      [
        {
          kana: "しゃ",
          romaji: "sha",
          tipTr: "し + küçük ゃ = “şa” (でんしゃ = tren!).",
          traceable: false,
        },
        {
          kana: "しゅ",
          romaji: "shu",
          tipTr: "し + küçük ゅ = “şu” (しゅみ = hobi).",
          traceable: false,
        },
        {
          kana: "しょ",
          romaji: "sho",
          tipTr: "し + küçük ょ = “şo” (いっしょ = birlikte).",
          traceable: false,
        },
      ],
      [
        {
          kana: "ちゃ",
          romaji: "cha",
          tipTr: "ち + küçük ゃ = “ça” (おちゃ = çay — Türkçeyle ne kadar yakın!).",
          traceable: false,
        },
        {
          kana: "ちゅ",
          romaji: "chu",
          tipTr: "ち + küçük ゅ = “çu” (tek akıcı hece).",
          traceable: false,
        },
        {
          kana: "ちょ",
          romaji: "cho",
          tipTr: "ち + küçük ょ = “ço” (ちょっと = biraz).",
          traceable: false,
        },
      ],
    ],
    words: [
      { kana: "おちゃ", romaji: "ocha", meaningTr: "çay", tokens: ["お", "ちゃ"] },
      { kana: "でんしゃ", romaji: "densha", meaningTr: "tren", tokens: ["で", "ん", "しゃ"] },
      { kana: "きょう", romaji: "kyou", meaningTr: "bugün", tokens: ["きょ", "う"] },
      { kana: "しゅみ", romaji: "shumi", meaningTr: "hobi", tokens: ["しゅ", "み"] },
    ],
  },

  // ===================== UNIT 3: KATAKANA 1–5 =====================
  {
    id: "katakana-a",
    unitIndex: 3,
    script: "katakana",
    title: "Katakana 1 · ア・イ・ウ・エ・オ",
    shortLabel: "ア・イ・ウ・エ・オ",
    subtitle: "Köşeli hatlarıyla ilk 5 Katakana ünlüsü",
    batches: [
      [
        {
          kana: "ア",
          romaji: "a",
          tipTr:
            "Katakana “a”. Keskin bir “A” baltası (axe) gibi köşeli ve nettir.",
        },
        {
          kana: "イ",
          romaji: "i",
          tipTr:
            "Katakana “i”. Eğik bir çatı ve dik bir direk — “İ” harfinin sadeleşmiş hâli gibi.",
        },
        {
          kana: "ウ",
          romaji: "u",
          tipTr:
            "Katakana “u”. Hiragana う harfinin köşeli ikizidir — üst çizgisi kısa ve diktir.",
        },
      ],
      [
        {
          kana: "エ",
          romaji: "e",
          tipTr:
            "Katakana “e”. Bir “e”lektrik direği veya büyük “I” profili gibi simetriktir.",
        },
        {
          kana: "オ",
          romaji: "o",
          tipTr:
            "Katakana “o”. Opera sahnesinde kollarını açmış bir şarkıcı gibi dinamik durur.",
        },
      ],
    ],
    words: [
      { kana: "エア", romaji: "ea", meaningTr: "hava (air)", tokens: ["エ", "ア"] },
      { kana: "アイ", romaji: "ai", meaningTr: "göz / sevgi", tokens: ["ア", "イ"] },
      { kana: "イエ", romaji: "ie", meaningTr: "ev", tokens: ["イ", "エ"] },
      { kana: "アオ", romaji: "ao", meaningTr: "mavi", tokens: ["ア", "オ"] },
    ],
  },
  {
    id: "katakana-ka",
    unitIndex: 3,
    script: "katakana",
    title: "Katakana 2 · カ・キ・ク・ケ・コ",
    shortLabel: "カ・キ・ク・ケ・コ",
    subtitle: "K satırı + uzun ünlü çizgisi (ー)",
    batches: [
      [
        {
          kana: "カ",
          romaji: "ka",
          tipTr:
            "Katakana “ka”. Hiragana か ile neredeyse aynı — sadece sağ üstteki nokta yok ve hatları keskin!",
        },
        {
          kana: "キ",
          romaji: "ki",
          tipTr:
            "Katakana “ki”. Hiragana き harfinin üstteki iki çizgisini aynen korur — anahtarın dişi gibi!",
        },
        {
          kana: "ク",
          romaji: "ku",
          tipTr:
            "Katakana “ku”. Kuğu boynu gibi tek taraftan kıvrılır.",
        },
      ],
      [
        {
          kana: "ケ",
          romaji: "ke",
          tipTr:
            "Katakana “ke”. Yan yatmış büyük bir “K” harfini andırır — ケーキ (pasta) kelimesinden hatırla!",
        },
        {
          kana: "コ",
          romaji: "ko",
          tipTr:
            "Katakana “ko”. Köşeli bir C / açık kutu — “ko”li köşesi gibi!",
        },
        {
          kana: "ー",
          romaji: "uzatma",
          tipTr:
            "Çok önemli Katakana işareti! Önceki sesli harfi uzatır: ケーキ = ke-e-ki (pasta), コーヒー = ko-o-hi-i (kahve)!",
          traceable: false,
        },
      ],
    ],
    words: [
      { kana: "キウイ", romaji: "kiui", meaningTr: "kivi", tokens: ["キ", "ウ", "イ"] },
      { kana: "ケーキ", romaji: "kēki", meaningTr: "pasta, kek", tokens: ["ケ", "ー", "キ"] },
      { kana: "カカオ", romaji: "kakao", meaningTr: "kakao", tokens: ["カ", "カ", "オ"] },
      { kana: "エコ", romaji: "eko", meaningTr: "ekolojik", tokens: ["エ", "コ"] },
    ],
  },
  {
    id: "katakana-sa",
    unitIndex: 3,
    script: "katakana",
    title: "Katakana 3 · サ・シ・ス・セ・ソ",
    shortLabel: "サ・シ・ス・セ・ソ",
    subtitle: "S satırı (シ ve ソ’nun yönüne dikkat!)",
    batches: [
      [
        {
          kana: "サ",
          romaji: "sa",
          tipTr: "Katakana “sa”. İki çubuğun üstünden geçen çit — “sa”lata (サラダ) bununla başlar.",
        },
        {
          kana: "シ",
          romaji: "shi",
          tipTr:
            "“Şi” sesi! İki küçük noktası YATAYDIR ve çizgisi aşağıdan yukarı doğru fırlar — gülümseyen bir yüz gibi!",
        },
        {
          kana: "ス",
          romaji: "su",
          tipTr:
            "“Su” sesi. Kayakta hızlanan bir sporcunun (スキー) bacakları gibi durur.",
        },
      ],
      [
        {
          kana: "セ",
          romaji: "se",
          tipTr:
            "Katakana “se”. Hiragana せ harfinin keskin köşeli hâlidir — hemen tanınır.",
        },
        {
          kana: "ソ",
          romaji: "so",
          tipTr:
            "“So” sesi! Tek noktası DİKEYDİR ve uzun çizgisi yukarıdan aşağı iner (ilerde ン ile karıştırmamak için yönünü sev!).",
        },
      ],
    ],
    words: [
      { kana: "アイス", romaji: "aisu", meaningTr: "dondurma", tokens: ["ア", "イ", "ス"] },
      { kana: "スキー", romaji: "sukī", meaningTr: "kayak", tokens: ["ス", "キ", "ー"] },
      { kana: "ソース", romaji: "sōsu", meaningTr: "sos", tokens: ["ソ", "ー", "ス"] },
      { kana: "ケース", romaji: "kēsu", meaningTr: "kutu, kılıf", tokens: ["ケ", "ー", "ス"] },
    ],
  },
  {
    id: "katakana-ta",
    unitIndex: 3,
    script: "katakana",
    title: "Katakana 4 · タ・チ・ツ・テ・ト",
    shortLabel: "タ・チ・ツ・テ・ト",
    subtitle: "T satırı ve tuzak çift シ vs ツ",
    batches: [
      [
        {
          kana: "タ",
          romaji: "ta",
          tipTr: "Katakana “ta”. ク (ku) harfinin ortasına tek bir çizgi eklendiğinde タ (ta) olur!",
        },
        {
          kana: "チ",
          romaji: "chi",
          tipTr: "“Çi” sesi. Küçük bir ok veya “çi”çek filizi gibi durur.",
        },
        {
          kana: "ツ",
          romaji: "tsu",
          tipTr:
            "Tuzak çift uyarısı! シ yatay bakarken ツ’nun iki noktası DİKEYDİR ve uzun çizgisi yukarıdan aşağı düşer!",
        },
      ],
      [
        {
          kana: "テ",
          romaji: "te",
          tipTr: "Katakana “te”. Telefon direği gibi üstte iki çubuk ve tek ayak — テスト (test) bununla başlar.",
        },
        {
          kana: "ト",
          romaji: "to",
          tipTr: "Katakana “to”. Bir direğe dayalı ok işareti — トマト (domates) kelimesinde iki kez geçer!",
        },
      ],
    ],
    words: [
      { kana: "テスト", romaji: "tesuto", meaningTr: "test, sınav", tokens: ["テ", "ス", "ト"] },
      { kana: "タクシー", romaji: "takushī", meaningTr: "taksi", tokens: ["タ", "ク", "シ", "ー"] },
      { kana: "コート", romaji: "kōto", meaningTr: "palto, mont", tokens: ["コ", "ー", "ト"] },
      { kana: "サイト", romaji: "saito", meaningTr: "web sitesi", tokens: ["サ", "イ", "ト"] },
    ],
  },
  {
    id: "katakana-na",
    unitIndex: 3,
    script: "katakana",
    title: "Katakana 5 · ナ・ニ・ヌ・ネ・ノ",
    shortLabel: "ナ・ニ・ヌ・ネ・ノ",
    subtitle: "N satırı ve günlük yabancı kelimeler",
    batches: [
      [
        {
          kana: "ナ",
          romaji: "na",
          tipTr: "Katakana “na”. Sade bir artı işareti gibi, alt ucu hafifçe sola kıvrılır.",
        },
        {
          kana: "ニ",
          romaji: "ni",
          tipTr: "Katakana “ni”. İki yatay çizgi — Japoncada 2 sayısı (二 / ni) ile aynı görünür!",
        },
        {
          kana: "ヌ",
          romaji: "nu",
          tipTr: "Katakana “nu”. Çapraz duran iki yemek çubuğu (noodle) gibi!",
        },
      ],
      [
        {
          kana: "ネ",
          romaji: "ne",
          tipTr: "Katakana “ne”. ネクタイ (kravat) kelimesinin ilk harfi — gömlek yakasına benzer.",
        },
        {
          kana: "ノ",
          romaji: "no",
          tipTr: "Katakana “no”. Tek eğik çizgi — ノート (defter) kelimesinin başı!",
        },
      ],
    ],
    words: [
      { kana: "ノート", romaji: "nōto", meaningTr: "defter", tokens: ["ノ", "ー", "ト"] },
      { kana: "テニス", romaji: "tenisu", meaningTr: "tenis", tokens: ["テ", "ニ", "ス"] },
      { kana: "ネクタイ", romaji: "nekutai", meaningTr: "kravat", tokens: ["ネ", "ク", "タ", "イ"] },
      { kana: "カヌー", romaji: "kanū", meaningTr: "kano", tokens: ["カ", "ヌ", "ー"] },
    ],
  },

  // ===================== UNIT 4: KATAKANA 6–10 + DAKUTEN =====================
  {
    id: "katakana-ha",
    unitIndex: 4,
    script: "katakana",
    title: "Katakana 6 · ハ・ヒ・フ・ヘ・ホ",
    shortLabel: "ハ・ヒ・フ・ヘ・ホ",
    subtitle: "H satırı ve コーヒー (kahve)!",
    batches: [
      [
        {
          kana: "ハ",
          romaji: "ha",
          tipTr: "Katakana “ha”. İki tarafa açılan çatı kanadı — 8 (八 / hachi) kanjisiyle aynı!",
        },
        {
          kana: "ヒ",
          romaji: "hi",
          tipTr: "Katakana “hi”. コーヒー (kahve) kelimesinin yıldızı!",
        },
        {
          kana: "フ",
          romaji: "fu",
          tipTr: "Katakana “fu” (hafifçe üfle). Tek köşeli büyük bir 7 gibi.",
        },
      ],
      [
        {
          kana: "ヘ",
          romaji: "he",
          tipTr: "Katakana “he”. Hiragana へ ile neredeyse birebir aynı — ücretsiz puan!",
        },
        {
          kana: "ホ",
          romaji: "ho",
          tipTr: "Katakana “ho”. ホテル (otel) kelimesinin başı — ağaç gibi dik ve iki yan dallı.",
        },
      ],
    ],
    words: [
      { kana: "コーヒー", romaji: "kōhī", meaningTr: "kahve", tokens: ["コ", "ー", "ヒ", "ー"] },
      { kana: "ナイフ", romaji: "naifu", meaningTr: "bıçak", tokens: ["ナ", "イ", "フ"] },
      { kana: "ヒーター", romaji: "hītā", meaningTr: "ısıtıcı", tokens: ["ヒ", "ー", "タ", "ー"] },
      { kana: "ハチ", romaji: "hachi", meaningTr: "arı / sekiz", tokens: ["ハ", "チ"] },
    ],
  },
  {
    id: "katakana-ma",
    unitIndex: 4,
    script: "katakana",
    title: "Katakana 7 · マ・ミ・ム・メ・モ",
    shortLabel: "マ・ミ・ム・メ・モ",
    subtitle: "M satırı — トマト, マスク, メモ",
    batches: [
      [
        {
          kana: "マ",
          romaji: "ma",
          tipTr: "Katakana “ma”. マスク (maske) kelimesinin ilk harfi.",
        },
        {
          kana: "ミ",
          romaji: "mi",
          tipTr: "Katakana “mi”. Üç paralel çizgi — müzik notasının 3 çizgisi (“do-re-mi”) gibi!",
        },
        {
          kana: "ム",
          romaji: "mu",
          tipTr: "Katakana “mu”. Üçgen bir kas gibi güçlü durur — チーム (takım) sonunda geçer.",
        },
      ],
      [
        {
          kana: "メ",
          romaji: "me",
          tipTr: "Katakana “me”. Çarpı şeklinde — メモ (not) ve メール (e-posta) bununla başlar.",
        },
        {
          kana: "モ",
          romaji: "mo",
          tipTr: "Katakana “mo”. Hiragana も’nun köşeli hâli — hemen tanırsın!",
        },
      ],
    ],
    words: [
      { kana: "トマト", romaji: "tomato", meaningTr: "domates", tokens: ["ト", "マ", "ト"] },
      { kana: "マスク", romaji: "masuku", meaningTr: "maske", tokens: ["マ", "ス", "ク"] },
      { kana: "メモ", romaji: "memo", meaningTr: "not", tokens: ["メ", "モ"] },
      { kana: "チーム", romaji: "chīmu", meaningTr: "takım", tokens: ["チ", "ー", "ム"] },
    ],
  },
  {
    id: "katakana-ya-ra",
    unitIndex: 4,
    script: "katakana",
    title: "Katakana 8 · ヤ・ユ・ヨ & ラ行",
    shortLabel: "ヤ・ユ・ヨ & ラ・リ・ル",
    subtitle: "Y ve R satırları — カメラ, ホテル, ミルク",
    batches: [
      [
        {
          kana: "ヤ",
          romaji: "ya",
          tipTr: "Katakana “ya”. Hiragana や’nın sadeleştirilmiş keskin hâli.",
        },
        {
          kana: "ユ",
          romaji: "yu",
          tipTr: "Katakana “yu”. Yan dönmüş bir “1” ve taban çizgisi — ユーロ (avro) bununla başlar.",
        },
        {
          kana: "ヨ",
          romaji: "yo",
          tipTr: "Katakana “yo”. Ters dönmüş bir “E” harfi gibi!",
        },
      ],
      [
        {
          kana: "ラ",
          romaji: "ra",
          tipTr: "Katakana “ra”. Üstte şapka, altta フ — カメラ (kamera) sonunda geçer.",
        },
        {
          kana: "リ",
          romaji: "ri",
          tipTr: "Katakana “ri”. Hiragana り ile neredeyse aynı — iki dikey çizgi!",
        },
        {
          kana: "ル",
          romaji: "ru",
          tipTr: "Katakana “ru”. İki bacak gibi açılır — ホテル (otel) ve ミルク (süt) içinde!",
        },
      ],
      [
        {
          kana: "レ",
          romaji: "re",
          tipTr: "Katakana “re”. Tek bir keskin onay işareti gibi — レモン (limon) bununla başlar.",
        },
        {
          kana: "ロ",
          romaji: "ro",
          tipTr: "Katakana “ro”. Tam bir kare — ロボット (robot) kafası gibi!",
        },
      ],
    ],
    words: [
      { kana: "カメラ", romaji: "kamera", meaningTr: "kamera", tokens: ["カ", "メ", "ラ"] },
      { kana: "ホテル", romaji: "hoteru", meaningTr: "otel", tokens: ["ホ", "テ", "ル"] },
      { kana: "ミルク", romaji: "miruku", meaningTr: "süt", tokens: ["ミ", "ル", "ク"] },
      { kana: "ルール", romaji: "rūru", meaningTr: "kural", tokens: ["ル", "ー", "ル"] },
    ],
  },
  {
    id: "katakana-wa",
    unitIndex: 4,
    script: "katakana",
    title: "Katakana 9 · ワ・ヲ・ン & ソ/ン Ayrımı",
    shortLabel: "ワ・ヲ・ン",
    subtitle: "Son 3 Katakana ve ソ (so) vs ン (n) sırrı",
    batches: [
      [
        {
          kana: "ワ",
          romaji: "wa",
          tipTr: "Katakana “wa”. ウ (u) harfinin tepesindeki dik çizgisiz hâli — ワイン (şarap)!",
        },
        {
          kana: "ヲ",
          romaji: "wo",
          tipTr: "Katakana “wo”. Günlük hayatta nadirdir, okunuşu “o” gibidir.",
        },
        {
          kana: "ン",
          romaji: "n",
          tipTr:
            "Tuzak çift sırrı! ソ (so) yukarıdan aşağı inerken, ン (n) YATAY nokta + aşağıdan yukarı fırlar (tıpkı シ gibi)!",
        },
      ],
    ],
    words: [
      { kana: "レモン", romaji: "remon", meaningTr: "limon", tokens: ["レ", "モ", "ン"] },
      { kana: "ワイン", romaji: "wain", meaningTr: "şarap", tokens: ["ワ", "イ", "ン"] },
      { kana: "エアコン", romaji: "eakon", meaningTr: "klima", tokens: ["エ", "ア", "コ", "ン"] },
      { kana: "メロン", romaji: "meron", meaningTr: "kavun", tokens: ["メ", "ロ", "ン"] },
    ],
  },
  {
    id: "katakana-dakuten",
    unitIndex: 4,
    script: "katakana",
    title: "Katakana 10 · Yumuşak & Birleşik Sesler",
    shortLabel: "ダ・ジ・ビ・パ・シャ",
    subtitle: "Gerçek tabelalar: テレビ, バス, パン, サラダ",
    batches: [
      [
        {
          kana: "ダ",
          romaji: "da",
          tipTr: "タ (ta) + ゛ = ダ (da). サラダ (salata) kelimesinin sonu!",
        },
        {
          kana: "ジ",
          romaji: "ji",
          tipTr: "シ (shi) + ゛ = ジ (ji). ラジオ (radyo) içinde geçer.",
        },
        {
          kana: "ズ",
          romaji: "zu",
          tipTr: "ス (su) + ゛ = ズ (zu). チーズ (peynir) kelimesinde!",
        },
      ],
      [
        {
          kana: "バ",
          romaji: "ba",
          tipTr: "ハ (ha) + ゛ = バ (ba). バス (otobüs) kelimesinin başı!",
        },
        {
          kana: "ビ",
          romaji: "bi",
          tipTr: "ヒ (hi) + ゛ = ビ (bi). テレビ (televizyon) kelimesinin sonu!",
        },
        {
          kana: "パ",
          romaji: "pa",
          tipTr: "ハ (ha) + ゜ = パ (pa). パン (ekmek) — her Japon fırınında görürsün!",
        },
      ],
      [
        {
          kana: "デ",
          romaji: "de",
          tipTr: "テ (te) + ゛ = デ (de). モデル (model) kelimesinde.",
        },
        {
          kana: "シャ",
          romaji: "sha",
          tipTr: "シ + küçük ャ = “şa” (シャツ = gömlek!).",
          traceable: false,
        },
      ],
    ],
    words: [
      { kana: "サラダ", romaji: "sarada", meaningTr: "salata", tokens: ["サ", "ラ", "ダ"] },
      { kana: "テレビ", romaji: "terebi", meaningTr: "televizyon", tokens: ["テ", "レ", "ビ"] },
      { kana: "バス", romaji: "basu", meaningTr: "otobüs", tokens: ["バ", "ス"] },
      { kana: "パン", romaji: "pan", meaningTr: "ekmek", tokens: ["パ", "ン"] },
      { kana: "シャツ", romaji: "shatsu", meaningTr: "gömlek", tokens: ["シャ", "ツ"] },
    ],
  },
];

export function findKanaLesson(id: string): KanaRowLesson | undefined {
  return KANA_ROW_LESSONS.find((lesson) => lesson.id === id);
}

/**
 * Returns every Kana character taught BEFORE (and optionally including) the given lesson.
 * Used to ensure practice distractors and word checks NEVER leak unseen characters!
 */
export function cumulativeTaughtChars(
  lessonId: string,
  includeCurrent = false,
): KanaTeachChar[] {
  const out: KanaTeachChar[] = [];
  for (const lesson of KANA_ROW_LESSONS) {
    if (lesson.id === lessonId) {
      if (includeCurrent) out.push(...lesson.batches.flat());
      break;
    }
    out.push(...lesson.batches.flat());
  }
  return out;
}

/**
 * Returns a deduplicated list of every character taught across all 24 Kana lessons
 * (excluding the prolongation mark ー). Used so the Kana final exam ONLY quizzes taught items.
 */
export function allTaughtKanaChars(): KanaTeachChar[] {
  const seen = new Set<string>();
  const out: KanaTeachChar[] = [];
  for (const lesson of KANA_ROW_LESSONS) {
    for (const ch of lesson.batches.flat()) {
      if (ch.kana === "ー" || seen.has(ch.kana)) continue;
      seen.add(ch.kana);
      out.push(ch);
    }
  }
  return out;
}
