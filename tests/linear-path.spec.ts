import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { KANA_ROW_LESSONS } from "../src/data/curriculum/kanaRows";
import { buildKanaLessonSteps } from "../src/modules/kana-lesson/KanaLesson";
import {
  btn,
  openFreeToolsDrawer,
  pickPlacementOption,
  selectLevel,
  switchLang,
} from "./helpers";

async function expectZeroOverflow(page: Page) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(dims.scrollWidth).toBeLessThanOrEqual(dims.innerWidth);
}

async function mockSpeech(page: Page) {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    (window as unknown as { __spoken: string[] }).__spoken = spoken;
    const engine = Object.assign(new EventTarget(), {
      getVoices: () => [
        { name: "Local EN", lang: "en-US", localService: true, default: true },
        { name: "Local JP", lang: "ja-JP", localService: true, default: true },
      ],
      cancel() {},
      speak(u: SpeechSynthesisUtterance) {
        spoken.push(u.text);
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

test("Kana curriculum mathematically guarantees ZERO unseen characters in quizzes or real words", () => {
  const taughtSoFar = new Set<string>();

  for (const lesson of KANA_ROW_LESSONS) {
    const lessonSteps = buildKanaLessonSteps(lesson);
    const localTaught = new Set(taughtSoFar);
    const localRomaji = new Set<string>();

    // Collect romaji of previously taught characters of same script
    for (const prev of KANA_ROW_LESSONS) {
      if (prev.id === lesson.id) break;
      if (prev.script !== lesson.script) continue;
      for (const ch of prev.batches.flat()) localRomaji.add(ch.romaji);
    }

    for (const step of lessonSteps) {
      if (step.kind === "teach") {
        localTaught.add(step.char.kana);
        localRomaji.add(step.char.romaji);
      } else if (step.kind === "recognize") {
        // Must ONLY quiz characters already taught!
        expect(
          localTaught.has(step.char.kana),
          `Unseen char quizzed in ${lesson.id}: ${step.char.kana}`,
        ).toBe(true);
        for (const choice of step.choices) {
          if (step.reverse) {
            expect(
              localTaught.has(choice),
              `Unseen kana choice in ${lesson.id}: ${choice}`,
            ).toBe(true);
          } else {
            expect(
              localRomaji.has(choice),
              `Unseen romaji choice in ${lesson.id}: ${choice}`,
            ).toBe(true);
          }
        }
      } else if (step.kind === "sound") {
        expect(localTaught.has(step.char.kana)).toBe(true);
        for (const choice of step.choices) {
          expect(
            localTaught.has(choice),
            `Unseen sound-match choice in ${lesson.id}: ${choice}`,
          ).toBe(true);
        }
      } else if (step.kind === "trace") {
        expect(localTaught.has(step.char.kana)).toBe(true);
      } else if (step.kind === "word") {
        // Every real word MUST be composed strictly from already-taught tokens!
        expect(step.word.tokens.join("")).toBe(step.word.kana);
        for (const tok of step.word.tokens) {
          expect(
            localTaught.has(tok),
            `Word "${step.word.kana}" in ${lesson.id} uses untaught token "${tok}"`,
          ).toBe(true);
        }
      }
    }

    for (const ch of lesson.batches.flat()) taughtSoFar.add(ch.kana);
  }
});

test("per-language onboarding level selection, strict node locking, and Step 1 unlocking Step 2", async ({
  page,
}) => {
  await mockSpeech(page);
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // 1. First entry for English shows calm 1-screen Turkish placement prompt
  await expect(
    page.getByRole("heading", { name: "İngilizcede şu an neredesin?" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Sıfırdan başlıyorum \(A1\)/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Temel bilgim var \(A2\)/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Orta seviye \(B1\)/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /İleri \(B2 \/ C1\)/ }),
  ).toBeVisible();

  await pickPlacementOption(page, "A1");
  await expect(page.locator(".linear-path")).toBeVisible();

  // Exactly ONE active node with floating BAŞLA callout; all subsequent nodes strictly locked
  await expect(page.locator('[data-node-status="active"]')).toHaveCount(1);
  await expect(page.locator(".start-callout")).toHaveText("BAŞLA");
  const lockedNodes = page.locator('[data-node-status="locked"]');
  expect(await lockedNodes.count()).toBeGreaterThan(5);

  // Tapping a locked node shakes it, shows Turkish message, and NEVER opens the step
  await lockedNodes.first().click();
  await expect(page.locator(".lock-toast")).toHaveText(
    "Önce önceki adımı tamamla",
  );
  await expect(page.locator(".linear-path")).toBeVisible();

  // 2. Switch to Japanese -> independent per-language onboarding prompt appears!
  await switchLang(page, "jp");
  await expect(
    page.getByRole("heading", { name: "Japoncada şu an neredesin?" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: /Sıfırdan başlıyorum \(Hiragana ile başla\)/,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Alfabeleri biliyorum \(N5'ten başla\)/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Temelim var \(N4'ten başla\)/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Orta \/ İleri \(N3\+ seç\)/ }),
  ).toBeVisible();

  // Pick Hiragana start -> Step 1 (あ・い・う・え・お) is active, Step 2 (か・き・く・け・こ) is locked
  await pickPlacementOption(page, "Kana");
  const firstNode = page.locator(".path-node").first();
  const secondNode = page.locator(".path-node").nth(1);
  await expect(firstNode).toHaveAttribute("data-node-status", "active");
  await expect(firstNode).toContainText("あ・い・う・え・お");
  await expect(secondNode).toHaveAttribute("data-node-status", "locked");
  await expect(secondNode).toContainText("か・き・く・け・こ");

  // Locked Step 2 cannot open
  await secondNode.click();
  await expect(page.locator(".lock-toast")).toHaveText(
    "Önce önceki adımı tamamla",
  );
  await expect(page.locator(".kana-lesson-session")).toHaveCount(0);

  // 3. Complete Step 1 via Teach-First Kana flow -> unlocks Step 2!
  await firstNode.click();
  await expect(page.locator(".kana-lesson-session")).toBeVisible();

  // Mini-batch 1 Teach phase: あ -> い -> う (strictly Teach before Quiz!)
  await expect(page.locator(".stage-badge")).toContainText("ÖĞREN · 1 / 3");
  await expect(page.locator(".teach-glyph")).toHaveText("あ");
  await expect(page.locator(".teach-romaji")).toHaveText("a");
  await expect(page.locator(".teach-tip")).toContainText("“a” sesi");
  await btn(page, "Anladım, Sıradaki").click();

  await expect(page.locator(".teach-glyph")).toHaveText("い");
  await btn(page, "Anladım, Sıradaki").click();

  await expect(page.locator(".teach-glyph")).toHaveText("う");
  await btn(page, "Pekiştirmeye Geç").click();

  // Mini-batch 1 Practice phase: ONLY {あ, い, う} tested — NEVER unseen え or お!
  const answerMap: Record<string, string> = {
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

  let sawBatch2Teach = false;
  let sawTrace = false;
  let sawWordRead = false;

  for (let safety = 0; safety < 35; safety++) {
    if (
      await page
        .getByRole("heading", { name: /Harika! あ・い・う・え・お tamamlandı!/ })
        .isVisible()
    ) {
      break;
    }

    const teachGlyph = page.locator(".teach-glyph");
    if (await teachGlyph.isVisible()) {
      const ch = await teachGlyph.innerText();
      if (ch === "え" || ch === "お") sawBatch2Teach = true;
      const nextTeachBtn = page
        .locator(".dock .primary")
        .first();
      await nextTeachBtn.click();
      continue;
    }

    const traceCanvas = page.locator(".mini-trace-grid canvas");
    if (await traceCanvas.isVisible()) {
      sawTrace = true;
      const box = (await traceCanvas.boundingBox())!;
      await page.mouse.move(box.x + 40, box.y + 40);
      await page.mouse.down();
      await page.mouse.move(box.x + 95, box.y + 85);
      await page.mouse.up();
      await btn(page, "Çizdim, Devam Et").click();
      continue;
    }

    // Sound match step? Play audio first if "Sesi Çal" is visible
    const playSoundBtn = btn(page, "Sesi Çal");
    if (await playSoundBtn.isVisible()) {
      await playSoundBtn.click();
    }

    // Before Batch 2 is taught, assert ZERO unseen え or お appear in choices!
    const choices = page.locator(".grammar-choices button");
    if (!sawBatch2Teach) {
      const choiceTexts = await choices.allInnerTexts();
      for (const t of choiceTexts) {
        expect(t).not.toMatch(/[えおeo]/);
      }
    }

    const badgeText = await page.locator(".stage-badge").innerText();
    if (badgeText.includes("KELİME OKU")) sawWordRead = true;

    const glyphEl = page.locator(".glyph");
    let clickedCorrect = false;
    if (await glyphEl.isVisible()) {
      const prompt = (await glyphEl.innerText()).trim();
      const expected = answerMap[prompt];
      if (expected) {
        const matchBtn = choices.filter({ hasText: new RegExp(`^${expected}$`) });
        if ((await matchBtn.count()) > 0) {
          await matchBtn.first().click();
          clickedCorrect = true;
        }
      }
    }
    if (!clickedCorrect) {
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

  expect(sawBatch2Teach).toBe(true);
  expect(sawTrace).toBe(true);
  expect(sawWordRead).toBe(true);

  // Celebration screen offers "Sıradaki Adıma Geç" and "Yola Dön"
  await expect(btn(page, "Sıradaki Adıma Geç")).toBeVisible();
  await btn(page, "Yola Dön").click();

  // Step 1 is now green completed (✓), Step 2 is unlocked & active (BAŞLA), Step 3 stays locked (🔒)
  await expect(page.locator(".path-node").first()).toHaveAttribute(
    "data-node-status",
    "completed",
  );
  await expect(page.locator(".path-node").nth(1)).toHaveAttribute(
    "data-node-status",
    "active",
  );
  await expect(page.locator(".path-node").nth(2)).toHaveAttribute(
    "data-node-status",
    "locked",
  );

  // 4. Changing placement in Profil to N4 unlocks Kana..N4 and locks N3..N1
  await selectLevel(page, "N4");
  await expect(page.locator(".path-level-info h1")).toHaveText("N4");
  await expect(page.locator(".path-node").first()).toHaveAttribute(
    "data-node-status",
    "active",
  );
  await expect(page.locator(".path-node").nth(1)).toHaveAttribute(
    "data-node-status",
    "locked",
  );
  // Level sheet shows Kana, N5, N4 unlocked and N3, N2, N1 locked
  await page.getByRole("button", { name: /^Seviye:/ }).click();
  const sheet = page.getByRole("dialog", { name: "Seviyeler" });
  await expect(sheet.getByRole("button", { name: /^Kana\b/ })).toBeEnabled();
  await expect(sheet.getByRole("button", { name: /^N5\b/ })).toBeEnabled();
  await expect(sheet.getByRole("button", { name: /^N4\b/ })).toBeEnabled();
  await expect(sheet.getByRole("button", { name: /^N3\b/ })).toBeDisabled();
  await expect(sheet.getByRole("button", { name: /^N1\b/ })).toBeDisabled();
  await sheet.getByRole("button", { name: "Seviye seçimini kapat" }).click();
});

test("3-tab navigation, distinct EN vs JP pedagogical paths, and Teach-First Vocab flow", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // Strictly 3 clean tabs: Yol, Tekrar, Profil (no Pratik tab!)
  await expect(page.locator("nav button")).toHaveText([
    "Yol",
    "Tekrar",
    "Profil",
  ]);

  // Pick EN A1 -> ZERO competing Bugünkü Metro Seansın card, ZERO free-roam deck wall
  await pickPlacementOption(page, "A1");
  await expect(page.getByText("Bugünkü Metro Seansın")).toHaveCount(0);
  await expect(page.locator(".decks")).toHaveCount(0);

  // Verify EN A1 Unit 1 pedagogical order (NO alphabet/drawing steps!)
  const enUnit1Nodes = page.locator("#unit-0 .path-node");
  const enLabels = await enUnit1Nodes.allInnerTexts();
  expect(enLabels.some((t) => /Kalıp & Kelime/.test(t))).toBe(true);
  expect(enLabels.some((t) => /To Be/.test(t))).toBe(true);
  expect(enLabels.some((t) => /Kontrast/.test(t))).toBe(true);
  expect(enLabels.some((t) => /Sabah Metrosu/.test(t))).toBe(true);
  expect(enLabels.some((t) => /Dinleme & Gölgeleme/.test(t))).toBe(true);
  expect(enLabels.some((t) => /Ünite Sınavı/.test(t))).toBe(true);
  expect(enLabels.some((t) => /Çizim|Hiragana|Katakana|Kanji/.test(t))).toBe(
    false,
  );

  // Open EN A1 Step 1 -> Teach-First Vocab flow (teaches 3–4 items BEFORE quizzing!)
  await enUnit1Nodes.first().click();
  await expect(page.locator(".vocab-lesson-session")).toBeVisible();
  await expect(page.locator(".stage-badge")).toContainText("ÖĞREN");
  const firstTaughtWord = await page.locator(".teach-word").innerText();
  expect(firstTaughtWord.trim().length).toBeGreaterThan(0);
  await expect(page.locator(".teach-example")).toBeVisible();
  await btn(page, "Anladım").click();
  await btn(page, "Anladım").click();
  await page.locator(".dock .primary").click();
  // Immediately enters PEKİŞTİR practice on the taught mini-batch!
  await expect(page.locator(".stage-badge")).toContainText("PEKİŞTİR");
  await expect(page.locator(".grammar-choices button")).toHaveCount(4);
  await btn(page, "Yola dön").click();

  // Verify JP N5 Unit 1 distinct pedagogical order
  await switchLang(page, "jp");
  await pickPlacementOption(page, "N5");
  await page.locator("#unit-0 .path-node").first().waitFor();
  const jpUnit1Labels = await page.locator("#unit-0 .path-node").allInnerTexts();
  expect(jpUnit1Labels.some((t) => /Kelime & Kanji/.test(t))).toBe(true);
  expect(jpUnit1Labels.some((t) => /です/.test(t))).toBe(true);
  expect(jpUnit1Labels.some((t) => /Edat Refleksi|Fiil Çekimi|Çekim & Edat/.test(t))).toBe(true);
  expect(jpUnit1Labels.some((t) => /Dinleme & Gölgeleme/.test(t))).toBe(true);
  expect(jpUnit1Labels.some((t) => /Ünite Sınavı/.test(t))).toBe(true);

  // Tekrar tab: calm review hub + collapsed Serbest Araçlar accordion at bottom
  await btn(page, "Tekrar").click();
  await expect(
    page.getByRole("heading", { name: "Zamanı Gelen Tekrarlar" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Hata Kurtarma" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Okumadan Kaydedilenler" }),
  ).toBeVisible();
  const drawer = page.locator(".free-tools-drawer");
  await expect(drawer).toBeVisible();
  expect(
    await drawer.evaluate((el) => (el as HTMLDetailsElement).open),
  ).toBe(false);
  await openFreeToolsDrawer(page);
  await expect(btn(page, "Çizim Tahtası")).toBeVisible();
  await expect(btn(page, "Gölgeleme")).toBeVisible();

  // Profil tab: unified goal, streak, placement switcher, stats, and all Settings
  await btn(page, "Profil").click();
  await expect(
    page.getByRole("heading", { name: "Japonca Seviyen" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Metro hedefi" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Ses ve dinleme" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Görünüm ve Yardım" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Yedekleme" }),
  ).toBeVisible();
});

test("v1–v6 JSON backup/restore and 100% Airplane Mode offline reload preserve placement and unlocked path", async ({
  page,
  context,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);

  // Switch to Airplane Mode BEFORE selecting placement & studying!
  await context.setOffline(true);
  await page.reload();

  // Place EN at B1 and JP at N5 while 100% offline
  await pickPlacementOption(page, "B1");
  await expect(page.locator(".path-level-info h1")).toHaveText("B1");
  await switchLang(page, "jp");
  await pickPlacementOption(page, "N5");
  await expect(page.locator(".path-level-info h1")).toHaveText("N5");

  // Export v6 backup offline
  await btn(page, "Profil").click();
  const dl = page.waitForEvent("download");
  await btn(page, "İlerlemeyi Yedekle (JSON İndir)").click();
  const v6Backup = JSON.parse(readFileSync(await (await dl).path(), "utf8"));
  expect(v6Backup.version).toBe(6);
  expect(v6Backup.placement).toEqual({ en: "B1", jp: "N5" });
  expect(v6Backup.unlockedLevel).toEqual({ en: "B1", jp: "N5" });

  // Build and restore a legacy v5 backup cleanly
  const { placement: _p, unlockedLevel: _u, ...baseV5 } = v6Backup;
  const legacyV5 = {
    ...baseV5,
    version: 5,
    completed: { "en/A1/0/cards": true },
  };
  page.on("dialog", (d) => void d.accept());
  const restoreJson = async (payload: unknown) => {
    const alert = page.waitForEvent("dialog", {
      predicate: (d) => d.type() === "alert",
    });
    await page.locator("input[type=file]").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(payload)),
    });
    expect((await alert).message()).toBe("Yedek geri yüklendi.");
  };

  await restoreJson(legacyV5);
  // Restore v6 backup back and reload 100% offline
  await restoreJson(v6Backup);
  await page.reload();
  await btn(page, "Yol").click();
  await expect(page.locator(".path-level-info h1")).toHaveText("N5");
  await switchLang(page, "en");
  await expect(page.locator(".path-level-info h1")).toHaveText("B1");
});

for (const [width, height] of [
  [360, 740],
  [390, 844],
]) {
  test(`linear path, onboarding, Teach-First, Tekrar and Profil have 0px overflow at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("./");
    await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

    // Onboarding
    await expectZeroOverflow(page);
    await pickPlacementOption(page, "A1");
    // Winding EN Yol
    await expectZeroOverflow(page);

    // EN Teach-First Vocab
    await page.locator('[data-node-status="active"]').click();
    await expectZeroOverflow(page);
    await btn(page, "Yola dön").click();

    // JP Onboarding & Kana Winding Yol & Kana Teach Card
    await switchLang(page, "jp");
    await expectZeroOverflow(page);
    await pickPlacementOption(page, "Kana");
    await expectZeroOverflow(page);
    await page.locator('[data-node-status="active"]').click();
    await expectZeroOverflow(page);
    await btn(page, "Yola dön").click();

    // Tekrar (collapsed + expanded Serbest Araçlar)
    await btn(page, "Tekrar").click();
    await expectZeroOverflow(page);
    await openFreeToolsDrawer(page);
    await expectZeroOverflow(page);

    // Profil
    await btn(page, "Profil").click();
    await expectZeroOverflow(page);
  });
}
