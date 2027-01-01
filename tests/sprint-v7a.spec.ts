import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Card, ContrastDrillItem } from "../src/data";
import { allTaughtKanaChars, KANA_ROW_LESSONS } from "../src/data/curriculum/kanaRows";
import {
  advancedDecks,
  englishDecks,
  englishExpansionDecks,
  intermediateDecks,
  upperIntermediateDecks,
} from "../src/data/decks";
import { buildJapaneseReflexQuestions } from "../src/engine/jpConjugate";
import { buildKanaLessonSteps } from "../src/modules/kana-lesson/KanaLesson";
import { buildTaughtExamPool } from "../src/modules/practice/Kana";
import { buildEnglishReflexQuestions } from "../src/engine/enReflex";
import {
  buildVocabSteps,
  normalizeOptionKey,
} from "../src/modules/vocab-lesson/VocabLesson";
import { btn, openPracticeMode, pickPlacementOption, selectLevel, switchLang } from "./helpers";

const loadJson = <T>(rel: string): T =>
  JSON.parse(readFileSync(rel, "utf8")) as T;

async function mockSpeech(page: Page) {
  await page.addInitScript(() => {
    const engine = Object.assign(new EventTarget(), {
      getVoices: () => [
        { name: "Local EN", lang: "en-US", localService: true, default: true },
        { name: "Local JP", lang: "ja-JP", localService: true, default: true },
      ],
      cancel() {},
      speak(u: SpeechSynthesisUtterance) {
        setTimeout(() => u.onend?.(new Event("end") as SpeechSynthesisEvent), 5);
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        rate = 1;
        lang = "";
        voice?: SpeechSynthesisVoice;
        onend?: (e: Event) => void;
        constructor(public text: string) {}
      },
    });
    Object.defineProperty(window, "speechSynthesis", { value: engine });
  });
}

test("P0-1: Zero duplicate Cloze/reverse/meaning options across ALL English decks and live 'How are you?' step", async ({
  page,
}) => {
  // 1. Exhaustive programmatic check across every English deck (all 58+ previously colliding cards)
  const deckMap = {
    ...englishDecks,
    ...intermediateDecks,
    ...upperIntermediateDecks,
    ...advancedDecks,
    ...englishExpansionDecks,
  };
  const allCards: Card[] = [];
  for (const id of Object.keys(deckMap)) {
    const rows = loadJson<Omit<Card, "id">[]>(`src/data/en/${id}.json`);
    for (const r of rows) allCards.push({ ...r, id: `${id}/${r.front}` });
  }

  let clozeChecked = 0;
  for (const id of Object.keys(deckMap)) {
    const rows = loadJson<Omit<Card, "id">[]>(`src/data/en/${id}.json`).map(
      (r) => ({ ...r, id: `${id}/${r.front}` }),
    );
    // Test in chunks of 10 (real path pacing)
    for (let i = 0; i < rows.length; i += 10) {
      const chunk = rows.slice(i, i + 10);
      const steps = buildVocabSteps(
        { title: id, unitTitle: id, cards: chunk },
        allCards,
        false,
      );
      for (const s of steps) {
        if (s.kind !== "practice") continue;
        const locale = s.mode === "meaning" ? "tr" : "en";
        const keys = s.options.map((opt) => normalizeOptionKey(opt, locale));
        expect(
          new Set(keys).size,
          `Duplicate normalized options in ${id} (${s.mode}) for "${s.card.front}": ${JSON.stringify(s.options)}`,
        ).toBe(s.options.length);
        expect(s.answer).toBeGreaterThanOrEqual(0);
        expect(s.options[s.answer]).toBeTruthy();
        if (s.mode === "cloze") {
          clozeChecked++;
          expect(
            keys.filter((k) => k === normalizeOptionKey(s.card.front, "en"))
              .length,
          ).toBe(1);
        }
      }
    }
  }
  expect(clozeChecked).toBeGreaterThan(20);

  // 2. Live UI check in EN A1 Step 1 ("How are you?" Cloze step)
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");
  await page.locator('[data-node-status="active"]').click();

  let sawHowAreYouCloze = false;
  for (let i = 0; i < 20; i++) {
    const clozeSentence = page.locator(".cloze-sentence");
    if (await clozeSentence.isVisible()) {
      const optionTexts = await page
        .locator(".grammar-choices button")
        .allInnerTexts();
      const normKeys = optionTexts.map((t) => normalizeOptionKey(t, "en"));
      expect(new Set(normKeys).size).toBe(optionTexts.length);
      if (normKeys.includes("how are you")) {
        sawHowAreYouCloze = true;
        const target = page
          .locator(".grammar-choices button")
          .filter({ hasText: /how are you/i })
          .first();
        await target.click();
        await expect(target).toHaveAttribute("data-mark", "correct");
        break;
      }
      await page.locator(".grammar-choices button").first().click();
    } else if (await page.locator(".grammar-choices button").first().isVisible()) {
      await page.locator(".grammar-choices button").first().click();
    }
    const dockBtn = page.locator(".dock .primary");
    const finishing = (await dockBtn.innerText()).includes("Dersi Tamamla");
    await dockBtn.click();
    if (finishing) {
      await expect(
        page.getByRole("heading", { name: /Harika! あ・い・う・え・お tamamlandı!/ }),
      ).toBeVisible();
      break;
    }
  }
  expect(sawHowAreYouCloze).toBe(true);
});

test("P0-2: Zero B2/C1 leakage in A1 Reflex and zero N4–N1 leakage in N5 Reflex", async ({
  page,
}) => {
  const drills = loadJson<ContrastDrillItem[]>("src/data/en/contrast_drills.json");
  const categories = [
    "all",
    "articles",
    "tense",
    "make-do",
    "since-for",
    "prepositions",
  ] as const;

  for (const cat of categories) {
    const qs = buildEnglishReflexQuestions(drills, "A1", cat, false, 10);
    expect(qs.length).toBeGreaterThanOrEqual(6);
    for (const q of qs) {
      expect(q.level, `Unexpected ${q.level} in A1 ${cat}: ${q.id}`).toBe("A1");
    }
  }

  for (const cat of ["all", "conjugation", "particles"] as const) {
    const jpQs = buildJapaneseReflexQuestions("N5", cat, 10, false);
    expect(jpQs.length).toBeGreaterThanOrEqual(8);
    for (const q of jpQs) {
      expect(q.level, `Unexpected ${q.level} in N5 ${cat}: ${q.id}`).toBe("N5");
    }
  }

  // Live UI verification in A1 Reflex ("a / an / the / Ø")
  const a1Sentences = new Set(
    drills.filter((d) => d.level === "A1").map((d) => d.sentence),
  );
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");
  await openPracticeMode(page, "Refleks");
  await btn(page, "a / an / the / Ø").click();
  await btn(page, "Refleks Turuna Başla (2 dk)").click();

  for (let i = 0; i < 6; i++) {
    const sentence = (
      await page.locator(".reflex-sentence strong").innerText()
    ).trim();
    expect(
      a1Sentences.has(sentence),
      `Non-A1 sentence leaked into A1 Reflex: ${sentence}`,
    ).toBe(true);
    await page.locator(".reflex-choices button").first().click();
    await btn(page, i === 5 ? "Sonucu Gör" : "Sonraki Soru").click();
  }
});

test("P0-3 & P1-5: Taught-only Kana exam, no 'uzatma' leak, and no Silent Mode spoiler", async ({
  page,
}) => {
  const taught = allTaughtKanaChars();
  const taughtSet = new Set(taught.map((c) => c.kana));
  const examPool = buildTaughtExamPool();

  expect(examPool.length).toBe(taught.length);
  for (const s of examPool) {
    expect(taughtSet.has(s.kana), `Untaught char in exam pool: ${s.kana}`).toBe(
      true,
    );
  }
  // Confirm previously leaked untaught chars are absent
  for (const untaught of ["び", "ぶ", "ぷ", "ぺ", "ガ", "ギ", "グ", "ぢゃ", "ぴょ"]) {
    expect(examPool.some((s) => s.kana === untaught)).toBe(false);
  }

  // Confirm "uzatma" never appears as a recognize choice
  for (const lesson of KANA_ROW_LESSONS) {
    const steps = buildKanaLessonSteps(lesson);
    for (const s of steps) {
      if (s.kind === "recognize") {
        expect(s.char.kana).not.toBe("ー");
        expect(s.choices).not.toContain("uzatma");
        expect(s.choices).not.toContain("ー");
      }
    }
  }

  // Live UI: Silent Mode sound step does NOT leak tipTr shape hint
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await btn(page, "Sessiz Metro Modu").click();
  await switchLang(page, "jp");
  await pickPlacementOption(page, "Kana");
  await page.locator('[data-node-status="active"]').click();

  let sawSilentPrompt = false;
  for (let i = 0; i < 12; i++) {
    const silentPrompt = page.locator(".teach-silent-prompt");
    if (await silentPrompt.isVisible()) {
      sawSilentPrompt = true;
      const text = await silentPrompt.innerText();
      expect(text).not.toMatch(/haç|şapka|iki küçük çizgi|kuş|yuvarlak/i);
      break;
    }
    const choices = page.locator(".grammar-choices button");
    if ((await choices.count()) > 0 && (await choices.first().isEnabled())) {
      await choices.first().click();
    }
    const dockBtn = page.locator(".dock .primary");
    const finishing = (await dockBtn.innerText()).includes("Dersi Tamamla");
    await dockBtn.click();
    if (finishing) {
      await expect(
        page.getByRole("heading", { name: /Harika! あ・い・う・え・お tamamlandı!/ }),
      ).toBeVisible();
      break;
    }
  }
  expect(sawSilentPrompt).toBe(true);

  // Live UI: Kana Bitirme Sınavı quizzes ONLY taught characters
  await btn(page, "Yola dön").click();
  await page.evaluate(async () => {
    const req = indexedDB.open("MetroLingo", 6);
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("learning", "readwrite");
        const store = tx.objectStore("learning");
        const get = store.get("state");
        get.onsuccess = () => {
          const state = get.result;
          const completed: Record<string, true> = {};
          const keys = [
            "jp/Kana/0/hiragana-a",
            "jp/Kana/0/hiragana-ka",
            "jp/Kana/0/hiragana-sa",
            "jp/Kana/0/hiragana-ta",
            "jp/Kana/0/hiragana-na",
            "jp/Kana/1/hiragana-ha",
            "jp/Kana/1/hiragana-ma",
            "jp/Kana/1/hiragana-ya",
            "jp/Kana/1/hiragana-ra",
            "jp/Kana/1/hiragana-wa",
            "jp/Kana/2/hiragana-dakuten-ga",
            "jp/Kana/2/hiragana-dakuten-za-da",
            "jp/Kana/2/hiragana-dakuten-ba-pa",
            "jp/Kana/2/hiragana-youon",
            "jp/Kana/3/katakana-a",
            "jp/Kana/3/katakana-ka",
            "jp/Kana/3/katakana-sa",
            "jp/Kana/3/katakana-ta",
            "jp/Kana/3/katakana-na",
            "jp/Kana/4/katakana-ha",
            "jp/Kana/4/katakana-ma",
            "jp/Kana/4/katakana-ya-ra",
            "jp/Kana/4/katakana-wa",
            "jp/Kana/4/katakana-dakuten",
          ];
          for (const k of keys) completed[k] = true;
          state.completed = { ...state.completed, ...completed };
          state.revision += 1;
          store.put(state, "state");
        };
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  });
  await page.reload();
  await expect(page.locator('[data-node-status="active"]')).toContainText(
    "Kana Sınavı",
  );
  await page.locator('[data-node-status="active"]').click();
  const taughtRomaji = new Set(taught.map((c) => c.romaji));
  for (let i = 0; i < 10; i++) {
    const prompt = (await page.locator(".glyph").innerText()).trim();
    const isKanaPrompt = !taughtRomaji.has(prompt);
    if (isKanaPrompt) {
      expect(taughtSet.has(prompt), `Untaught exam prompt: ${prompt}`).toBe(
        true,
      );
    } else {
      const choices = await page.locator(".grammar-choices button").allInnerTexts();
      for (const ch of choices) {
        expect(taughtSet.has(ch.trim()), `Untaught exam choice: ${ch}`).toBe(
          true,
        );
      }
    }
    await page.locator(".grammar-choices button").first().click();
    await btn(page, i === 9 ? "Sonucu Gör" : "Sonraki Soru").click();
  }
});

test("P0-4: <70% VocabLesson does NOT unlock next node and offers 'Takıldıklarını Tekrar Dene'", async ({
  page,
}) => {
  const dailyCards = loadJson<{ front: string; meaning: string; translation: string }[]>(
    "src/data/en/daily.json",
  );
  const byFront = new Map(dailyCards.map((c) => [c.front, c.meaning]));
  const byMeaning = new Map(dailyCards.map((c) => [c.meaning, c.front]));
  const byTranslation = new Map(dailyCards.map((c) => [c.translation, c.front]));

  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");
  await page.locator('[data-node-status="active"]').click();

  // Intentionally answer every practice question WRONG (0% accuracy!)
  for (let safety = 0; safety < 60; safety++) {
    if (
      await page
        .getByRole("heading", { name: "Neredeyse oldu! Bir tur daha pekiştirelim" })
        .isVisible()
    ) {
      break;
    }
    const choices = page.locator(".grammar-choices button");
    if ((await choices.count()) > 0 && (await choices.first().isEnabled())) {
      const heading = (
        await page.locator(".teach-quiz-card h1").innerText()
      ).trim();
      let correctText: string | undefined;
      if (heading.includes("Boşluğa")) {
        correctText = byTranslation.get(
          (await page.locator(".cloze-hint").innerText()).trim(),
        );
      } else if (heading.includes("karşılığını")) {
        correctText = byMeaning.get(
          (await page.locator(".teach-word").innerText()).trim(),
        );
      } else {
        correctText = byFront.get(
          (await page.locator(".teach-word").innerText()).trim(),
        );
      }
      const targetNorm = correctText
        ? normalizeOptionKey(correctText, heading.includes("anlamı") ? "tr" : "en")
        : "";
      const count = await choices.count();
      let pickedWrong = false;
      for (let k = 0; k < count; k++) {
        const txt = await choices.nth(k).innerText();
        const kNorm = normalizeOptionKey(
          txt,
          heading.includes("anlamı") ? "tr" : "en",
        );
        if (kNorm !== targetNorm) {
          await choices.nth(k).click();
          pickedWrong = true;
          break;
        }
      }
      if (!pickedWrong) await choices.first().click();
    }
    const dockBtn = page.locator(".dock .primary");
    const finishing = (await dockBtn.innerText()).includes("Dersi Tamamla");
    await dockBtn.click();
    if (finishing) {
      await expect(
        page.getByRole("heading", { name: "Neredeyse oldu! Bir tur daha pekiştirelim" }),
      ).toBeVisible();
      break;
    }
  }

  // Must NOT show confetti, completion heading, or unlock next node!
  await expect(page.locator(".celebration")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Ders tamamlandı!" }),
  ).toHaveCount(0);
  await expect(btn(page, "Sıradaki Adıma Geç")).toHaveCount(0);
  await expect(btn(page, "Takıldıklarını Tekrar Dene")).toBeVisible();

  await btn(page, "Yola Dön").click();
  await expect(page.locator(".path-node").first()).toHaveAttribute(
    "data-node-status",
    "active",
  );
  await expect(page.locator(".path-node").nth(1)).toHaveAttribute(
    "data-node-status",
    "locked",
  );
});

test("P1-1, P1-2, P1-3, P1-4: 360x740 Onboarding/Path fit, disabled canvas button, bite-sized pacing & Profile totals", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // P1-2: EN Onboarding expanded B2/C1 sub-buttons fit cleanly above bottom nav
  await page.getByRole("button", { name: /İleri \(B2 \/ C1\)/ }).click();
  const navTop = (await page.locator("nav").boundingBox())!.y;
  for (const lvl of ["B2", "C1"]) {
    const box = (
      await page
        .locator(".onboarding-sublevels")
        .getByRole("button", { name: new RegExp(`^${lvl}\\b`) })
        .boundingBox()
    )!;
    expect(box.y + box.height).toBeLessThanOrEqual(navTop + 1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // P1-3: Profile shows true static totals for BOTH languages BEFORE lazy packs open
  await btn(page, "Profil").click();
  const jpStats = page.getByRole("region", { name: "Japonca Kana–N1" });
  await expect(jpStats.getByText("Pekiştirilen kartlar").locator("..")).toContainText("0 / 1592");
  await expect(jpStats.getByText("Çalışılan Kanji").locator("..")).toContainText("0 / 450");
  await expect(jpStats.getByText("Tamamlanan dil bilgisi dersleri").locator("..")).toContainText("0 / 58");
  await expect(jpStats.getByText("Tamamlanan hikâyeler").locator("..")).toContainText("0 / 31");
  const enStats = page.getByRole("region", { name: "İngilizce A1–C1" });
  await expect(enStats.getByText("Pekiştirilen kartlar").locator("..")).toContainText("0 / 1500");
  await expect(enStats.getByText("Tamamlanan dil bilgisi dersleri").locator("..")).toContainText("0 / 50");
  await expect(enStats.getByText("Tamamlanan hikâyeler").locator("..")).toContainText("0 / 29");

  // P1-1: Path header & [A1 ▾] pill stay visible at 360x740
  await btn(page, "Yol").click();
  await pickPlacementOption(page, "A1");
  await expect(page.locator(".linear-path")).toBeVisible();
  const headerBox = (await page.locator("header.topbar").boundingBox())!;
  const pillBox = (
    await page.getByRole("button", { name: /^Seviye: A1/ }).boundingBox()
  )!;
  expect(headerBox.y).toBeGreaterThanOrEqual(0);
  expect(pillBox.y).toBeGreaterThanOrEqual(0);
  expect(pillBox.y + pillBox.height).toBeLessThanOrEqual(740);

  // JP Onboarding expanded N3/N2/N1 fit cleanly above nav
  await switchLang(page, "jp");
  await page.getByRole("button", { name: /Orta \/ İleri \(N3\+ seç\)/ }).click();
  for (const lvl of ["N3", "N2", "N1"]) {
    const box = (
      await page
        .locator(".onboarding-sublevels")
        .getByRole("button", { name: new RegExp(`^${lvl}\\b`) })
        .boundingBox()
    )!;
    expect(box.y + box.height).toBeLessThanOrEqual(navTop + 1);
  }

  // N5 path header & [N5 ▾] visible + bite-sized pacing (<= 24 steps per vocab node!)
  await selectLevel(page, "N5");
  const n5PillBox = (
    await page.getByRole("button", { name: /^Seviye: N5/ }).boundingBox()
  )!;
  expect(n5PillBox.y).toBeGreaterThanOrEqual(0);
  await page.locator('[data-node-status="active"]').click();
  const n5StepLabel = await page.locator(".grammar-session-bar span").innerText();
  const n5StepTotal = Number(n5StepLabel.split("/")[1].trim());
  expect(n5StepTotal).toBeLessThanOrEqual(24);
  await btn(page, "Yola dön").click();

  // P1-4: .primary:disabled looks clearly inactive until user draws on canvas
  await selectLevel(page, "Kana");
  await page.locator(".path-node").first().click();
  for (let i = 0; i < 15; i++) {
    const traceCanvas = page.locator(".mini-trace-grid canvas");
    if (await traceCanvas.isVisible()) {
      const doneBtn = btn(page, "Çizdim, Devam Et");
      await expect(doneBtn).toBeDisabled();
      const styles = await doneBtn.evaluate((el) => ({
        opacity: parseFloat(getComputedStyle(el).opacity),
        cursor: getComputedStyle(el).cursor,
      }));
      expect(styles.opacity).toBeLessThan(0.6);
      expect(styles.cursor).toBe("not-allowed");

      const box = (await traceCanvas.boundingBox())!;
      await page.mouse.move(box.x + 40, box.y + 40);
      await page.mouse.down();
      await page.mouse.move(box.x + 100, box.y + 90);
      await page.mouse.up();

      await expect(doneBtn).toBeEnabled();
      expect(
        await doneBtn.evaluate((el) => parseFloat(getComputedStyle(el).opacity)),
      ).toBe(1);
      break;
    }
    const choices = page.locator(".grammar-choices button");
    if ((await choices.count()) > 0 && (await choices.first().isEnabled())) {
      await choices.first().click();
    }
    const dockBtn = page.locator(".dock .primary");
    const finishing = (await dockBtn.innerText()).includes("Dersi Tamamla");
    await dockBtn.click();
    if (finishing) {
      await expect(
        page.getByRole("heading", { name: /Harika! あ・い・う・え・お tamamlandı!/ }),
      ).toBeVisible();
      break;
    }
  }
});

test("Unified SRS bridge & live Tekrar badge update after KanaLesson and Reflex", async ({
  page,
}) => {
  await mockSpeech(page);
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await switchLang(page, "jp");
  await pickPlacementOption(page, "Kana");

  // Initially 0 due -> badge MUST be hidden
  await expect(page.locator("nav .nav-badge")).toHaveCount(0);

  // Complete Kana Step 1 (hiragana-a) with 1 intentional miss and the rest correct
  const ansMap: Record<string, string> = {
    あ: "a",
    い: "i",
    う: "u",
    え: "e",
    お: "o",
    a: "あ",
    i: "い",
    u: "う",
    e: "え",
    o: "お",
    あい: "ai",
    いえ: "ie",
    うえ: "ue",
    あお: "ao",
  };
  let missedOnce = false;
  await page.locator('[data-node-status="active"]').click();
  for (let i = 0; i < 40; i++) {
    if (
      await page
        .getByRole("heading", { name: /Harika! あ・い・う・え・お tamamlandı!/ })
        .isVisible()
    ) {
      break;
    }
    const traceCanvas = page.locator(".mini-trace-grid canvas");
    if (await traceCanvas.isVisible()) {
      const box = (await traceCanvas.boundingBox())!;
      await page.mouse.move(box.x + 40, box.y + 40);
      await page.mouse.down();
      await page.mouse.move(box.x + 95, box.y + 85);
      await page.mouse.up();
      await btn(page, "Çizdim, Devam Et").click();
      continue;
    }
    const playBtn = btn(page, "Sesi Çal");
    if (await playBtn.isVisible()) await playBtn.click();

    const choices = page.locator(".grammar-choices button");
    if ((await choices.count()) > 0) {
      const glyph = page.locator(".glyph");
      let expected: string | undefined;
      if (await glyph.isVisible()) {
        expected = ansMap[(await glyph.innerText()).trim()];
      }
      if (!missedOnce && expected) {
        // Click a wrong option once to prove it lands in "Takıldığın kartlar"
        const count = await choices.count();
        for (let k = 0; k < count; k++) {
          const t = (await choices.nth(k).innerText()).trim();
          if (t !== expected) {
            await choices.nth(k).click();
            missedOnce = true;
            break;
          }
        }
      } else if (expected) {
        const match = choices.filter({ hasText: new RegExp(`^${expected}$`) });
        if ((await match.count()) > 0) await match.first().click();
        else await choices.first().click();
      } else {
        await choices.first().click();
      }
    }
    const dockBtn = page.locator(".dock .primary");
    const finishing = (await dockBtn.innerText()).includes("Dersi Tamamla");
    await dockBtn.click();
    if (finishing) {
      await expect(
        page.getByRole("heading", { name: /Harika! あ・い・う・え・お tamamlandı!/ }),
      ).toBeVisible();
      break;
    }
  }

  await btn(page, "Yola Dön").click();
  // Live badge on bottom Tekrar tab now shows "5"!
  await expect(page.locator("nav .nav-badge")).toHaveText("5");

  await btn(page, "Tekrar").click();
  await expect(
    page.getByRole("button", { name: "5 Kartı Şimdi Tekrar Et" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Takıldığın kartlar.*[1-9]\d* kart/ }),
  ).toBeVisible();

  // Trigger a Reflex miss -> Hatalı refleks soruları row shows 1 soru and badge increases!
  await openPracticeMode(page, "Refleks");
  await btn(page, "Edatlar (は/が/を/に/で)").click();
  await btn(page, "Refleks Turuna Başla (2 dk)").click();
  // Click through options until we trigger at least 1 miss
  for (let i = 0; i < 6; i++) {
    await page.locator(".reflex-choices button").first().click();
    const banner = await page.locator(".reflex-active .feedback-banner").getAttribute("data-mark");
    if (banner === "incorrect") break;
    await btn(page, i === 5 ? "Sonucu Gör" : "Sonraki Soru").click();
  }
  await btn(page, "Tekrar").click();
  await expect(
    page.getByRole("button", { name: /Hatalı refleks soruları.*[1-9]\d* soru/ }),
  ).toBeVisible();
});
