import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const lists = {
  N5: {
    cards: ["n5", "n5_expansion"],
    expansion: ["n5_daily_expansion", 150],
    kanji: ["kanji_writing", "kanji_writing_n5"],
    grammar: ["grammar", "grammar_n5"],
    stories: ["stories", "stories_n5"],
    totals: { cards: 250, kanji: 80, grammar: 18, stories: 12 },
    lengths: [6, 8],
  },
  N4: {
    cards: ["n4"],
    expansion: ["n4_expansion", 180],
    kanji: ["kanji_writing_n4"],
    grammar: ["grammar_n4"],
    stories: ["stories_n4"],
    totals: { cards: 180, kanji: 130, grammar: 14, stories: 6 },
    originalKanji: 60,
    lengths: [8, 10],
  },
  N3: advancedLevel("n3", 120, 160, 40, 105, 10, 5),
  N2: advancedLevel("n2", 100, 150, 35, 80, 8, 4),
  N1: advancedLevel("n1", 80, 130, 30, 55, 8, 4),
};

function advancedLevel(suffix, cards, expansion, originalKanji, kanji, grammar, stories) {
  return {
    cards: [suffix],
    expansion: [`${suffix}_expansion`, expansion],
    kanji: [`kanji_writing_${suffix}`],
    grammar: [`grammar_${suffix}`],
    stories: [`stories_${suffix}`],
    totals: { cards, kanji, grammar, stories },
    originalKanji,
    lengths: [8, 10],
    themes: stories,
  };
}

const ids = new Set();
const words = new Set();
const kanjiWords = new Set();
const sourcePacks = new Map();
const normalize = (text) =>
  text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("tr");
const kanaPattern =
  /^[\p{Script=Hiragana}\p{Script=Katakana}ー〜、。！？「」・___\s]+$/u;
const romajiPattern = /^[\p{Script=Latin}\s0-9'’….,?!_–-]+$/u;
const generic =
  /^(?:(?:özel )?isim|fiil|zarf|zamir|sıfat|(?:zaman|saat|gün|yer|kişi|sayı) (?:adı|zarfı|ifadesi)|(?:özne|yön|bitiş noktası|başlangıç noktası|ek bilgi) parçacığı|kibar ?(?:biçim|rica)(?: kalıbı)?)[.!]?$/iu;

function unique(set, key, label) {
  assert(!set.has(key), `${label}: ${key}`);
  set.add(key);
}

function required(text, label) {
  assert(typeof text === "string" && text.trim(), label);
}

function explanation(text, label) {
  required(text, label);
  assert(
    text.trim().split(/\s+/).length >= 5 && !generic.test(text.trim()),
    label,
  );
}

function annotated(reading, romaji, label) {
  required(reading, `${label}: reading`);
  required(romaji, `${label}: romaji`);
  assert(kanaPattern.test(reading), `${label}: invalid reading ${reading}`);
  assert(romajiPattern.test(romaji), `${label}: invalid romaji ${romaji}`);
}

function pack(names) {
  return names.flatMap((name) => {
    const content = readFileSync(
      new URL(`../src/data/jp/${name}.json`, import.meta.url),
      "utf8",
    );
    sourcePacks.set(name, content);
    return JSON.parse(content).map((row) => ({ ...row, pack: name }));
  });
}

function checkGrammarText(line, label) {
  required(line?.text, label);
  annotated(line.furigana, line.romaji, label);
}

const legacyPairs = new Set();
const newWordPairs = new Set();

function checkPair(isNew, word, meaning, label) {
  const pair = JSON.stringify([normalize(word), normalize(meaning)]);
  if (isNew) {
    assert(
      !legacyPairs.has(pair),
      `Duplicate legacy word and meaning in ${label}: ${pair}`,
    );
    unique(newWordPairs, pair, `Duplicate new word and meaning in ${label}`);
  } else {
    // Earlier packs reuse some words across flashcards, drawing and reading.
    legacyPairs.add(pair);
  }
}
let tokenCount = 0;
const originalFronts = new Set();
const expansionFrontsJp = new Set();
for (const card of pack(["hiragana", "katakana"])) {
  const label = `${card.pack}/${card.front}`;
  unique(ids, label, "Duplicate Kana ID");
  unique(words, JSON.stringify([normalize(card.front), normalize(card.hint)]), "Duplicate Kana pair");
  required(card.example, `${label} example`);
  required(card.translation, `${label} translation`);
  annotated(card.reading, card.romaji, label);
  assert.equal(card.reading, card.furigana, label);
}
assert.equal(words.size, 92);

for (const [level, config] of Object.entries(lists)) {
  const cards = pack(config.cards);
  const [expansionName, expansionSize] = config.expansion;
  const expansion = pack([expansionName]);
  assert.equal(expansion.length, expansionSize, `${level} expansion size`);
  const kanji = pack(config.kanji);
  const grammar = pack(config.grammar);
  const stories = pack(config.stories);
  for (const [kind, rows] of Object.entries({
    cards,
    kanji,
    grammar,
    stories,
  })) {
    assert.equal(rows.length, config.totals[kind], `${level} ${kind}`);
  }

  assert.equal(
    new Set(cards.map(({ theme }) => theme)).size,
    config.themes ?? 6,
  );
  const themes = new Set(cards.map(({ theme }) => theme));
  if (level === "N1") {
    themes.delete("literary");
    themes.add("media");
  }
  assert.deepEqual(new Set(expansion.map(({ theme }) => theme)), themes);
  for (const card of [...cards, ...expansion]) {
    const label = `${card.pack}/${card.front}`;
    unique(ids, label, "Duplicate ID");
    for (const field of [
      "front",
      "theme",
      "meaning",
      "example",
      "translation",
    ]) {
      required(card[field], `${label}: ${field}`);
    }
    const pair = JSON.stringify([
      normalize(card.front),
      normalize(card.meaning),
    ]);
    unique(words, pair, "Duplicate flashcard word and meaning");
    if (card.pack === expansionName) {
      unique(expansionFrontsJp, normalize(card.front), "Duplicate Japanese expansion headword");
    } else {
      originalFronts.add(normalize(card.front));
      checkPair(config.themes, card.front, card.meaning, label);
    }
    annotated(card.reading, card.romaji, label);
    assert.equal(card.reading, card.furigana, label);
    annotated(card.exampleKana, card.exampleRomaji, `${label} example`);
  }

  for (const [index, entry] of kanji.entries()) {
    const label = `${entry.pack}/${entry.character}`;
    unique(ids, entry.character, "Duplicate kanji");
    assert(/^\p{Unified_Ideograph}$/u.test(entry.character), label);
    assert(Number.isInteger(entry.strokes) && entry.strokes > 0, label);
    for (const field of ["meaning", "on", "kun"])
      required(entry[field], `${label}: ${field}`);
    const { example } = entry;
    assert(example.text?.includes(entry.character), label);
    required(example.translation, label);
    const pair = JSON.stringify([
      normalize(example.text),
      normalize(example.translation),
    ]);
    unique(kanjiWords, pair, "Duplicate kanji word and meaning");
    if (index < (config.originalKanji ?? kanji.length)) {
      checkPair(config.themes, example.text, example.translation, label);
    } else {
      explanation(example.note, `${label}: component memory tip`);
      assert(/^[\p{Script=Katakana}ー・]+$/u.test(entry.on), `${label}: on reading`);
      assert(entry.kun === "—" || /^[\p{Script=Hiragana}・]+$/u.test(entry.kun), `${label}: kun reading`);
    }
    annotated(example.reading, example.romaji, label);
    assert.equal(example.reading, example.furigana, label);
    if (example.note !== undefined) explanation(example.note, label);
  }

  for (const lesson of grammar) {
    unique(ids, lesson.id, "Duplicate ID");
    required(lesson.title, lesson.id);
    required(lesson.formula, lesson.id);
    explanation(lesson.explanation, lesson.id);
    assert.equal(lesson.examples.length, 3, lesson.id);
    for (const example of lesson.examples) {
      checkGrammarText(example, lesson.id);
      required(example.translation, lesson.id);
    }

    assert.equal(lesson.exercises.length, 4, lesson.id);
    assert.deepEqual(
      new Set(lesson.exercises.map(({ type }) => type)),
      new Set(["fill", "build", "type"]),
      lesson.id,
    );
    for (const ex of lesson.exercises) {
      unique(ids, ex.id, "Duplicate ID");
      required(ex.prompt, ex.id);
      explanation(ex.feedback, ex.id);
      if (ex.type === "fill") {
        checkGrammarText(ex.sentence, ex.id);
        assert(ex.sentence.text.includes("___"), ex.id);
        assert.equal(
          new Set(ex.options.map(({ text }) => text)).size,
          4,
          ex.id,
        );
        assert(ex.options[ex.answer], ex.id);
        for (const option of ex.options) checkGrammarText(option, ex.id);
      } else if (ex.type === "build") {
        assert.deepEqual(
          [...ex.order].sort((a, b) => a - b),
          ex.chips.map((_, i) => i),
          ex.id,
        );
        for (const chip of ex.chips) checkGrammarText(chip, ex.id);
      } else {
        checkGrammarText(ex.answer, ex.id);
      }
    }
  }

  for (const story of stories) {
    unique(ids, story.id, "Duplicate ID");
    assert.equal(story.level, level, story.id);
    const [min, max] = config.lengths;
    assert(
      story.sentences.length >= min && story.sentences.length <= max,
      story.id,
    );
    for (const sentence of story.sentences) {
      required(sentence.ending, story.id);
      required(sentence.translationTr, story.id);
      assert(sentence.tokens.length > 0, story.id);
      for (const token of sentence.tokens) {
        const label = `${story.id} / ${token.surface}`;
        required(token.surface, label);
        required(token.meaningTr, label);
        explanation(token.note, label);
        annotated(token.reading, token.romaji, label);
        checkPair(config.themes, token.surface, token.meaningTr, label);
        tokenCount++;
      }
    }
    assert.equal(story.questions.length, 3, story.id);
    for (const question of story.questions) {
      required(question.promptTr, story.id);
      assert.equal(new Set(question.optionsTr).size, 3, story.id);
      assert(
        question.optionsTr[question.answer] &&
          story.sentences[question.evidence - 1],
        story.id,
      );
      explanation(question.feedbackTr, story.id);
    }
  }
  console.log(
    `${level}: ${cards.length + expansion.length} cards, ${kanji.length} kanji, ${grammar.length} lessons / ${grammar.flatMap((l) => l.exercises).length} exercises, ${stories.length} stories / ${stories.flatMap((s) => s.questions).length} questions.`,
  );
}
for (const front of expansionFrontsJp) {
  assert(!originalFronts.has(front), `Japanese expansion headword already exists: ${front}`);
}
for (const pair of kanjiWords) {
  assert(!words.has(pair), `Duplicate vocabulary and kanji word-and-meaning pair: ${pair}`);
}
assert.equal(expansionFrontsJp.size, 770);
assert.equal(words.size, 1592);
assert.equal(kanjiWords.size, 450);

console.log(
  `Validated ${tokenCount} story tokens. Zero duplicate IDs, duplicate word-and-meaning pairs, generic or empty notes, or missing reading and romaji fields.`,
);

const englishCardPacks = {
  base: { daily: 50, travel: 40, shopping: 40, work: 40, time: 40, feelings: 40, a1_expansion: 75, a2_expansion: 75 },
  B1: { b1_phrasal: 30, b1_workplace: 30, b1_opinions: 30, b1_idioms: 30, b1_problems: 30, b1_expansion: 200 },
  B2: { b2_leadership: 25, b2_coordination: 25, b2_collocations: 25, b2_debate: 25, b2_idioms: 25, b2_recovery: 25, b2_expansion: 225 },
  C1: { c1_precision: 30, c1_executive: 30, c1_idioms: 30, c1_collocations: 30, c1_rhetoric: 30, c1_expansion: 225 },
};
const englishPairs = new Set();
const expansionFronts = new Set();
const existingFronts = new Set();
const normalizeEnglish = (value) =>
  value.normalize("NFKC").trim().replace(/\s+/gu, " ").replace(/’/g, "'").toLowerCase();

for (const [name, expectedCount] of Object.entries(
  Object.assign({}, ...Object.values(englishCardPacks)),
)) {
  const raw = readFileSync(new URL(`../src/data/en/${name}.json`, import.meta.url), "utf8");
  sourcePacks.set(name, raw);
  const cards = JSON.parse(raw);
  assert.equal(cards.length, expectedCount, `English pack size: ${name}`);
  for (const card of cards) {
    const id = `${name}/${card.front}`;
    unique(ids, id, "Duplicate card ID");
    for (const field of ["front", "meaning", "example", "translation"]) {
      required(card[field], `${id}: ${field}`);
    }
    const front = normalizeEnglish(card.front);
    const meaning = normalize(card.meaning).replace(/\s+/gu, " ");
    unique(englishPairs, JSON.stringify([front, meaning]), "Duplicate English word and meaning");
    if (name.endsWith("_expansion")) {
      unique(expansionFronts, front, "Duplicate expansion headword");
      if (/^a[12]_expansion$/.test(name)) required(card.hint, `${id}: hint`);
    } else {
      existingFronts.add(front);
    }
  }
}
for (const front of expansionFronts) {
  assert(!existingFronts.has(front), `Expansion headword already exists: ${front}`);
}
assert.equal(englishPairs.size, 1500);
console.log(`Validated ${englishPairs.size} English cards, including ${expansionFronts.size} expansion cards. Zero duplicate IDs or word-and-meaning pairs.`);

const contrastRaw = readFileSync(
  new URL("../src/data/en/contrast_drills.json", import.meta.url),
  "utf8",
);
const contrastDrills = JSON.parse(contrastRaw);
assert(
  Array.isArray(contrastDrills) && contrastDrills.length >= 50,
  "contrast_drills.json must have at least 50 items",
);
const contrastCategories = new Set([
  "articles",
  "tense",
  "make-do",
  "since-for",
  "prepositions",
]);
const contrastLevels = new Set(["A1", "A2", "B1", "B2", "C1"]);
const seenContrastCategories = new Set();
const seenContrastLevels = new Set();
const contrastIds = new Set();
for (const item of contrastDrills) {
  unique(contrastIds, item.id, "Duplicate contrast drill ID");
  assert(
    contrastCategories.has(item.category),
    `Invalid contrast category: ${item.category}`,
  );
  assert(
    contrastLevels.has(item.level),
    `Invalid contrast level: ${item.level}`,
  );
  seenContrastCategories.add(item.category);
  seenContrastLevels.add(item.level);
  required(item.promptTr, `${item.id}: promptTr`);
  required(item.sentence, `${item.id}: sentence`);
  assert(item.sentence.includes("___"), `${item.id}: missing ___ blank`);
  assert(
    Array.isArray(item.options) &&
      item.options.length === 4 &&
      new Set(item.options).size === 4,
    `${item.id}: must have 4 unique options`,
  );
  assert(
    Number.isInteger(item.answer) && item.options[item.answer] !== undefined,
    `${item.id}: invalid answer index`,
  );
  explanation(item.tipTr, `${item.id}: tipTr`);
}
assert.deepEqual(
  seenContrastCategories,
  contrastCategories,
  "All 5 English contrast categories must be covered",
);
assert.deepEqual(
  seenContrastLevels,
  contrastLevels,
  "All 5 English levels (A1–C1) must be covered in contrast_drills.json",
);
console.log(
  `Validated ${contrastDrills.length} English contrastive reflex drills across 5 categories and 5 levels.`,
);

const roleplayPacks = [
  { lang: "en", expectedCount: 11, validLevels: new Set(["A1", "A2", "B1", "B2", "C1"]) },
  { lang: "jp", expectedCount: 14, validLevels: new Set(Object.keys(lists)) },
];
const roleplayContents = new Map();
const seenRoleplayIds = new Set();
const newRoleplayCounts = new Map(
  ["B1", "B2", "C1", "N4", "N3", "N2", "N1"].map((level) => [level, 0]),
);

for (const cfg of roleplayPacks) {
  const raw = readFileSync(
    new URL(`../src/data/${cfg.lang}/roleplays.json`, import.meta.url),
    "utf8",
  );
  roleplayContents.set(cfg.lang, raw);
  const scenarios = JSON.parse(raw);
  assert(
    Array.isArray(scenarios) && scenarios.length === cfg.expectedCount,
    `${cfg.lang}/roleplays.json must have ${cfg.expectedCount} scenarios`,
  );

  const occupiedUnits = new Set();
  for (const sc of scenarios) {
    unique(seenRoleplayIds, sc.id, "Duplicate roleplay scenario ID");
    unique(ids, sc.id, "Duplicate content ID");
    assert.equal(sc.lang, cfg.lang, `${sc.id}: lang mismatch`);
    assert(
      cfg.validLevels.has(sc.level),
      `${sc.id}: invalid level ${sc.level}`,
    );
    assert(
      Number.isInteger(sc.unitIndex) && sc.unitIndex >= 0,
      `${sc.id}: invalid unitIndex`,
    );
    unique(occupiedUnits, `${sc.level}/${sc.unitIndex}`, "Multiple roleplays in one unit");
    const newScenario = newRoleplayCounts.has(sc.level);
    if (newScenario) {
      newRoleplayCounts.set(sc.level, newRoleplayCounts.get(sc.level) + 1);
      assert.equal(sc.turns.length, 5, `${sc.id}: expected 5 turns`);
    }
    for (const field of [
      "titleTr",
      "subtitleTr",
      "settingTr",
      "npcName",
      "npcRoleTr",
      "npcAvatar",
    ]) {
      required(sc[field], `${sc.id}: ${field}`);
    }
    if (cfg.lang === "jp") {
      required(sc.politenessNoteTr, `${sc.id}: politenessNoteTr`);
      assert(
        sc.politenessNoteTr.includes("丁寧語"),
        `${sc.id}: politenessNoteTr must reference 丁寧語`,
      );
      if (newScenario) {
        assert(sc.unitIndex < (lists[sc.level].themes ?? 6), `${sc.id}: unknown unit`);
        assert(sc.politenessNoteTr.includes("敬語"), `${sc.id}: missing 敬語 coaching`);
      }
      annotated(
        sc.closingLine?.furigana,
        sc.closingLine?.romaji,
        `${sc.id} closingLine`,
      );
      assert.equal(sc.closingLine.reading, sc.closingLine.furigana, sc.id);
    }
    required(sc.closingLine?.text, `${sc.id}: closingLine.text`);
    required(
      sc.closingLine?.translationTr,
      `${sc.id}: closingLine.translationTr`,
    );

    assert(
      Array.isArray(sc.turns) && sc.turns.length >= 4 && sc.turns.length <= 6,
      `${sc.id}: must have 4–6 turns`,
    );
    const turnMap = new Map();
    for (const turn of sc.turns) {
      assert(!turnMap.has(turn.id), `${sc.id}: duplicate turn ID ${turn.id}`);
      turnMap.set(turn.id, turn);
    }
    assert(
      turnMap.has(sc.startTurnId),
      `${sc.id}: missing startTurnId ${sc.startTurnId}`,
    );

    const choiceIds = new Set();
    for (const turn of sc.turns) {
      const tLabel = `${sc.id}/${turn.id}`;
      if (newScenario) unique(ids, turn.id, "Duplicate turn ID");
      required(turn.npcLine?.text, `${tLabel}: npcLine.text`);
      required(
        turn.npcLine?.translationTr,
        `${tLabel}: npcLine.translationTr`,
      );
      if (cfg.lang === "jp") {
        annotated(
          turn.npcLine.furigana,
          turn.npcLine.romaji,
          `${tLabel} npcLine`,
        );
        assert.equal(turn.npcLine.reading, turn.npcLine.furigana, tLabel);
      }
      required(turn.promptTr, `${tLabel}: promptTr`);
      assert(
        Array.isArray(turn.choices) && turn.choices.length === 3,
        `${tLabel}: must have 3 choices`,
      );
      const tones = new Set();
      const reactions = new Set();
      for (const ch of turn.choices) {
        const cLabel = `${tLabel}/${ch.id}`;
        unique(choiceIds, ch.id, `${sc.id}: duplicate choice ID`);
        required(ch.text, `${cLabel}: text`);
        required(ch.translationTr, `${cLabel}: translationTr`);
        required(ch.registerTagTr, `${cLabel}: registerTagTr`);
        required(ch.npcReaction?.text, `${cLabel}: npcReaction.text`);
        required(
          ch.npcReaction?.translationTr,
          `${cLabel}: npcReaction.translationTr`,
        );
        explanation(ch.coachTr, `${cLabel}: coachTr`);
        tones.add(ch.tone);
        if (newScenario) {
          unique(ids, ch.id, "Duplicate choice ID");
          unique(reactions, ch.npcReaction.text, `${tLabel}: repeated NPC reaction`);
          if (ch.tone !== "natural") assert.equal(ch.nextTurnId, turn.id, cLabel);
        }
        if (cfg.lang === "jp") {
          annotated(ch.furigana, ch.romaji, `${cLabel} choice`);
          annotated(
            ch.npcReaction.furigana,
            ch.npcReaction.romaji,
            `${cLabel} npcReaction`,
          );
          assert.equal(ch.reading, ch.furigana, cLabel);
          assert.equal(ch.npcReaction.reading, ch.npcReaction.furigana, cLabel);
        }
        assert(
          ch.nextTurnId === null || turnMap.has(ch.nextTurnId),
          `${cLabel}: broken nextTurnId ${ch.nextTurnId}`,
        );
      }
      assert.deepEqual(
        tones,
        new Set(["natural", "awkward", "wrong"]),
        `${tLabel}: choices must cover natural, awkward, wrong`,
      );
    }

    // Walk natural branch from startTurnId and verify full reachability with no cycles
    const visited = new Set();
    let cursor = sc.startTurnId;
    while (cursor !== null) {
      assert(!visited.has(cursor), `${sc.id}: cycle detected at ${cursor}`);
      visited.add(cursor);
      const turn = turnMap.get(cursor);
      assert(turn, `${sc.id}: broken turn pointer ${cursor}`);
      const natural = turn.choices.find((c) => c.tone === "natural");
      cursor = natural.nextTurnId;
    }
    assert.equal(
      visited.size,
      sc.turns.length,
      `${sc.id}: orphan turn(s) unreachable from natural path`,
    );
  }
  console.log(
    `Validated ${scenarios.length} ${cfg.lang.toUpperCase()} roleplay scenarios (valid graphs, coaching, and ${cfg.lang === "jp" ? "furigana/romaji/丁寧語" : "pragmatic tones"}).`,
  );
}
for (const [level, count] of newRoleplayCounts) {
  assert.equal(count, 2, `${level}: expected two roleplays`);
}

if (process.argv.includes("--precache")) {
  const dist = new URL("../dist/", import.meta.url);
  const assets = new URL("assets/", dist);
  const names = readdirSync(assets);
  const worker = readFileSync(new URL("sw.js", dist), "utf8");
  for (const [packName, content] of sourcePacks) {
    const file = names.find(
      (name) =>
        name.startsWith(packName + "-") &&
        name.endsWith(".json") &&
        readFileSync(new URL(name, assets), "utf8") === content,
    );
    assert(
      file && worker.includes(`url:"assets/${file}"`),
      `Missing precache entry: ${packName}`,
    );
  }
  const contrastFile = names.find(
    (name) =>
      name.startsWith("contrast_drills-") &&
      name.endsWith(".json") &&
      readFileSync(new URL(name, assets), "utf8") === contrastRaw,
  );
  assert(
    contrastFile && worker.includes(`url:"assets/${contrastFile}"`),
    "Missing precache entry: contrast_drills",
  );
  for (const [lang, raw] of roleplayContents) {
    const file = names.find(
      (name) =>
        name.startsWith("roleplays-") &&
        name.endsWith(".json") &&
        readFileSync(new URL(name, assets), "utf8") === raw,
    );
    assert(
      file && worker.includes(`url:"assets/${file}"`),
      `Missing precache entry: ${lang}/roleplays.json`,
    );
  }
  for (const level of Object.keys(lists)) {
    const module = names.find(
      (name) => name.startsWith(level + "-") && name.endsWith(".js"),
    );
    assert(
      module && worker.includes(`url:"assets/${module}"`),
      `Missing curriculum module: ${level}`,
    );
  }
  console.log(
    `Workbox precaches all ${sourcePacks.size} validated content packs, contrast_drills.json, both EN/JP roleplays.json packs, and ${Object.keys(lists).length} Japanese curriculum modules.`,
  );
}
