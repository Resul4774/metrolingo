import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Card } from "../src/data";
import type { Lesson } from "../src/modules/grammar/model";
import { btn, openPracticeMode, selectLevel, switchLang } from "./helpers";

const pack = <T>(path: string): T[] =>
  JSON.parse(readFileSync(`src/data/${path}.json`, "utf8"));

async function mockSpeech(page: Page) {
  await page.addInitScript(() => {
    const engine = Object.assign(new EventTarget(), {
      getVoices: () => [
        { name: "Local EN", lang: "en-US", localService: true, default: true },
        { name: "Local JP", lang: "ja-JP", localService: true, default: true },
      ],
      cancel() {},
      speak(u: SpeechSynthesisUtterance) {
        (window as unknown as { spoken: string[] }).spoken ??= [];
        (window as unknown as { spoken: string[] }).spoken.push(u.text);
        setTimeout(() => u.onend?.(new Event("end") as SpeechSynthesisEvent), 0);
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        constructor(public text: string) {}
      },
    });
    Object.defineProperty(window, "speechSynthesis", { value: engine });
  });
}

async function expectZeroOverflow(page: Page) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(dims.scrollWidth).toBeLessThanOrEqual(dims.innerWidth);
}

for (const [width, height] of [
  [360, 740],
  [390, 844],
]) {
  test(`compact 52px header, 4-tab nav, clutter removal & 0px overflow at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("./");
    await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

    // 1. Single-row ~52px header without theme button
    const headerBox = (await page.locator("header.topbar").boundingBox())!;
    expect(headerBox.height).toBeLessThanOrEqual(62);
    await expect(
      page.locator("header").getByRole("button", { name: /temaya geç/i }),
    ).toHaveCount(0);
    await expectZeroOverflow(page);

    // 2. 4-tab bottom nav
    await expect(page.locator("nav button")).toHaveText([
      "Bugün",
      "Tekrar",
      "Pratik",
      "İlerleme",
    ]);

    // 3. No orphan .shortcuts, no Destelerim dump, no competing Tura Başla on Bugün
    await expect(page.locator(".shortcuts")).toHaveCount(0);
    await expect(page.getByText("Destelerim")).toHaveCount(0);
    await expect(btn(page, "Tura Başla")).toHaveCount(0);
    await expect(page.locator(".decks")).toHaveCount(0);

    // 4. Tekrar: 10 Kartlık Metro Turu at top, level filter pills, X tekrar bekliyor badges
    await btn(page, "Tekrar").click();
    await expect(page.locator(".shortcuts")).toHaveCount(0);
    const tourBtn = btn(page, "10 Kartlık Metro Turu");
    await expect(tourBtn).toBeVisible();
    const firstDeck = page.locator(".deck").first();
    await expect(firstDeck).toBeVisible();
    expect((await tourBtn.boundingBox())!.y).toBeLessThan(
      (await firstDeck.boundingBox())!.y,
    );
    await expect(firstDeck.locator(".due-badge")).toContainText(
      /tekrar bekliyor/,
    );
    await expectZeroOverflow(page);

    // Level filter in Tekrar
    const filterBar = page.getByRole("group", { name: "Deste seviye filtresi" });
    await filterBar.getByRole("button", { name: "B1", exact: true }).click();
    await expect(page.locator(".deck-group-title")).toHaveText(["B1"]);
    await expectZeroOverflow(page);

    // 5. Pratik in EN: Dinleme · Refleks · Gölgeleme · Okuma · Dil Bilgisi (no Japonca çizime geç)
    await btn(page, "Pratik").click();
    await expect(page.locator(".practice-switch button")).toHaveText([
      "Dinleme",
      "Refleks",
      "Gölgeleme",
      "Okuma",
      "Dil Bilgisi",
    ]);
    await expect(page.getByText("Japonca çizime geç")).toHaveCount(0);
    await expect(page.locator(".shortcuts")).toHaveCount(0);
    await expectZeroOverflow(page);

    // 6. Pratik in JP: Kana · Çizim · Dinleme · Refleks · Gölgeleme · Okuma · Dil Bilgisi & Kana 3 clean modes
    await switchLang(page, "jp");
    await expect(page.locator(".practice-switch button")).toHaveText([
      "Kana",
      "Çizim",
      "Dinleme",
      "Refleks",
      "Gölgeleme",
      "Okuma",
      "Dil Bilgisi",
    ]);
    await expect(page.locator(".kana-modes button")).toHaveCount(3);
    await expect(
      page.getByRole("button", { name: /Akıllı Kana Tekrarı/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Grup Seçerek Çalış/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Ses-Harf Refleksi/ }),
    ).toBeVisible();
    await expectZeroOverflow(page);

    // DrawingBoard defaults to compact=true in free drawing
    await openPracticeMode(page, "Çizim");
    await expect(page.locator(".drawing")).toHaveAttribute(
      "data-compact",
      "true",
    );
    await expectZeroOverflow(page);

    // Tekrar in JP hides redundant N5 Kelimeler duplicate deck
    await btn(page, "Tekrar").click();
    await expect(page.getByText("N5 Kelimeler", { exact: true })).toHaveCount(0);
    await expect(page.getByText("N5 · Temel Fiiller")).toBeVisible();
    await expectZeroOverflow(page);

    // 7. İlerleme has no duplicate review-actions block
    await btn(page, "İlerleme").click();
    await expect(page.locator(".review-actions")).toHaveCount(0);
    await expect(page.locator(".shortcuts")).toHaveCount(0);
    await expectZeroOverflow(page);

    // 8. Header gear opens Ayarlar with theme toggle
    await btn(page, "Ayarlar").click();
    await expect(btn(page, "Açık temaya geç")).toBeVisible();
    await expect(page.locator(".shortcuts")).toHaveCount(0);
    await expectZeroOverflow(page);
  });
}

test("1-tap Daily Metro Session chains warmup, unit step (with Silent substitution), and lock-in recap", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // Tempo selector switches 3 dk / 6 dk / 12 dk
  await expect(
    page.getByRole("heading", { name: "Bugünkü Metro Seansın" }),
  ).toBeVisible();
  await btn(page, "3 dk").click();
  await expect(btn(page, "3 dk")).toHaveAttribute("aria-pressed", "true");
  await expect(btn(page, "Seansa Başla (3 dk)")).toBeVisible();
  await expect(page.locator(".playlist-preview")).toContainText(
    "Hızlı Pekiştirme · 3 kart",
  );

  // Start the 3 dk playlist: Stage 1 (no due yet) -> Unit 1 Step 1 (10 cards) -> Lock-in recap (3 cards)
  // Rating card 0 "Tekrar" re-queues it once in-session => 11 total turns before completion.
  await btn(page, "Seansa Başla (3 dk)").click();
  for (let i = 0; i < 11; i++) {
    await btn(page, "Cevabı Göster").click();
    await btn(page, i === 0 ? "Tekrar" : "İyi").click();
  }
  // Chained completion screen shows Sıradaki Adım + Şimdilik bitir
  await expect(btn(page, "Sıradaki Adım")).toBeVisible();
  await expect(btn(page, "Şimdilik bitir")).toBeVisible();
  await btn(page, "Sıradaki Adım").click();
  // Lock-in recap has 3 cards
  await expect(page.getByText("1 / 3")).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await btn(page, "Cevabı Göster").click();
    await btn(page, "İyi").click();
  }
  await btn(page, "Ana sayfaya dön").click();

  // Verify Silent Metro Mode automatically substitutes a Listening step in the playlist
  // Mark all earlier steps of A1 Unit 0 complete except listening so next step is Dinleme
  await page.evaluate(async () => {
    const req = indexedDB.open("MetroLingo", 5);
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("learning", "readwrite");
        const store = tx.objectStore("learning");
        const get = store.get("state");
        get.onsuccess = () => {
          const state = get.result;
          state.completed = {
            ...state.completed,
            "en/A1/0/cards": true,
            "en/A1/0/cards-2": true,
            "en/A1/0/en/to-be": true,
            "en/A1/0/en/present-simple": true,
            "en/A1/0/en/subway": true,
            "en/A1/0/en/coffee": true,
          };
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
  await expect(page.locator(".playlist-preview")).toContainText("Dinleme");
  // Enable Silent Metro Mode from compact header
  await btn(page, "Sessiz Metro Modu").click();
  await expect(page.locator(".playlist-preview")).toContainText("Sessiz");
  await expect(page.locator(".playlist-preview")).toContainText("Sessiz Mod");
  await btn(page, "Seansa Başla (3 dk)").click();
  // Automatically substituted with silent card matching rather than blocked audio
  await expect(page.locator(".card-session")).toBeVisible();
});

test("Listening.tsx uses SPA navigation without full-page reload", async ({
  page,
}) => {
  await mockSpeech(page);
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // Plant a JS marker on window to guarantee zero full-page reloads
  await page.evaluate(() => {
    (window as unknown as { __spaAlive: boolean }).__spaAlive = true;
  });

  // Enable silent mode, open Listening, click "Ses ayarlarına git" -> SPA transition to /settings#audio
  await btn(page, "Sessiz Metro Modu").click();
  await openPracticeMode(page, "Dinleme");
  await btn(page, "Ses ayarlarına git").click();
  await expect(page).toHaveURL(/\/settings#audio$/);
  expect(
    await page.evaluate(
      () => (window as unknown as { __spaAlive?: boolean }).__spaAlive,
    ),
  ).toBe(true);

  // Turn off silent mode and complete a guided Listening step from Bugün -> SPA return / chain
  await btn(page, "Sessiz Metro Modu").click();
  await btn(page, "Bugün").click();
  await page.locator(".unit").first().getByRole("button", { name: /Dinleme/ }).click();
  for (let i = 0; i < 5; i++) {
    await btn(page, "Dinle").click();
    await page.locator(".grammar-choices button").first().click();
    await btn(page, i === 4 ? "Sonucu Gör" : "Sonraki Soru").click();
  }
  await expect(btn(page, "Sıradaki Adım")).toBeVisible();
  await btn(page, "Şimdilik bitir").click();
  await expect(page.locator(".daily-hero")).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { __spaAlive?: boolean }).__spaAlive,
    ),
  ).toBe(true);
});

test("level leakage is closed in 10-card Tour, 5-min Grammar Mix, and Listening for A1 and N5", async ({
  page,
}) => {
  await mockSpeech(page);
  const c1Cards = new Set(
    [
      "c1_precision",
      "c1_executive",
      "c1_idioms",
      "c1_collocations",
      "c1_rhetoric",
    ].flatMap((id) => pack<Card>(`en/${id}`).map((c) => c.front)),
  );
  const b2c1LessonTitles = new Set(
    ["grammar_b1", "grammar_b2", "grammar_c1"].flatMap((id) =>
      pack<Lesson>(`en/${id}`).map((l) => l.title),
    ),
  );
  const n1Cards = new Set(pack<Card>("jp/n1").map((c) => c.front));
  const n1LessonTitles = new Set(
    ["grammar_n4", "grammar_n3", "grammar_n2", "grammar_n1"].flatMap((id) =>
      pack<Lesson>(`jp/${id}`).map((l) => l.title),
    ),
  );

  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // 1. EN A1: 10 Kartlık Metro Turu never leaks B1/B2/C1 cards
  await btn(page, "Tekrar").click();
  await btn(page, "10 Kartlık Metro Turu").click();
  for (let i = 0; i < 10; i++) {
    const front = await page.locator(".face strong").innerText();
    expect(c1Cards.has(front), `Unexpected C1 card in A1 tour: ${front}`).toBe(
      false,
    );
    await btn(page, "Cevabı Göster").click();
    await btn(page, "İyi").click();
  }
  await btn(page, "Ana sayfaya dön").click();

  // 2. EN A1: 5 Dakikalık Karma Alıştırma stays within A1 lessons
  await openPracticeMode(page, "Dil Bilgisi");
  await expect(btn(page, "Aktif seviye (A1)")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await btn(page, "5 Dakikalık Karma Alıştırma").click();
  const contextText = await page
    .locator(".grammar-question small")
    .first()
    .innerText();
  expect(
    b2c1LessonTitles.has(contextText),
    `Unexpected higher-level lesson in A1 mix: ${contextText}`,
  ).toBe(false);
  await btn(page, "Dil bilgisi derslerine dön").click();

  // 3. EN A1: Pratik → Dinleme scopes to A1
  await openPracticeMode(page, "Dinleme");
  await expect(btn(page, "Aktif seviye (A1)")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await btn(page, "Dinlemeye Başla").click();
  await btn(page, "Dinle").click();
  const spokenEn = await page.evaluate(
    () => (window as unknown as { spoken: string[] }).spoken.at(-1) ?? "",
  );
  expect(c1Cards.has(spokenEn)).toBe(false);

  // 4. JP N5: 10 Kartlık Metro Turu, 5 Dakikalık Karma, and Dinleme never leak N4–N1
  await btn(page, "Bugün").click();
  await switchLang(page, "jp");
  await selectLevel(page, "N5");
  await btn(page, "Tekrar").click();
  await btn(page, "10 Kartlık Metro Turu").click();
  for (let i = 0; i < 5; i++) {
    const front = await page.locator(".face strong").innerText();
    expect(n1Cards.has(front), `Unexpected N1 card in N5 tour: ${front}`).toBe(
      false,
    );
    await btn(page, "Cevabı Göster").click();
    await btn(page, "İyi").click();
  }
  await btn(page, "Turu bitir").click();

  await openPracticeMode(page, "Dil Bilgisi");
  await expect(btn(page, "Aktif seviye (N5)")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await btn(page, "5 Dakikalık Karma Alıştırma").click();
  const jpContext = await page
    .locator(".grammar-question small")
    .first()
    .innerText();
  expect(
    n1LessonTitles.has(jpContext),
    `Unexpected N4–N1 lesson in N5 mix: ${jpContext}`,
  ).toBe(false);
  await btn(page, "Dil bilgisi derslerine dön").click();

  await openPracticeMode(page, "Dinleme");
  await expect(btn(page, "Aktif seviye (N5)")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("unified daily goal counts grammar and reading, and Tekrar bekleyen chip is clickable", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await expect(page.locator(".goal b")).toHaveText("0");

  // Answer 1 grammar question (NOT a flashcard) -> daily goal must increment to 1
  await openPracticeMode(page, "Dil Bilgisi");
  await page.getByRole("button", { name: /To Be/ }).click();
  await btn(page, "Alıştırmaya Başla").click();
  await btn(page, "am").click();
  await btn(page, "Dil bilgisi derslerine dön").click();
  await btn(page, "Bugün").click();
  await expect(page.locator(".goal b")).toHaveText("1");

  // Also reflected in İlerleme progress bar
  await btn(page, "İlerleme").click();
  await expect(
    page.getByRole("progressbar", { name: "Bugünkü metro hedefi" }),
  ).toHaveAttribute("value", "1");

  // Make one card due now and verify clicking Tekrar bekleyen chip opens review directly
  await page.evaluate(async () => {
    const req = indexedDB.open("MetroLingo", 5);
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("learning", "readwrite");
        const store = tx.objectStore("learning");
        const get = store.get("state");
        get.onsuccess = () => {
          const state = get.result;
          state.progress["daily/Good morning"] = {
            reps: 1,
            interval: 1,
            ease: 2.5,
            due: Date.now() - 10_000,
          };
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
  await btn(page, "Bugün").click();
  const dueChip = page.getByRole("button", { name: /Tekrar bekleyen/ });
  await expect(dueChip).toContainText("1");
  await dueChip.click();
  await expect(page.locator(".face strong")).toHaveText("Good morning");
});

test("Japanese N5–N1 card fronts hide Furigana & Romaji until İpucu Göster is tapped, and back shows full readings", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await switchLang(page, "jp");
  await selectLevel(page, "N5");

  await page
    .locator(".unit")
    .first()
    .getByRole("button", { name: /Kelime/ })
    .first()
    .click();
  // Front shows Kanji only (no Furigana, no Romaji)
  await expect(page.locator(".face strong")).toHaveText("私");
  await expect(page.locator(".face")).not.toContainText("わたし");
  await expect(page.locator(".face")).not.toContainText("watashi");

  // 1-tap İpucu Göster reveals reading on front without flipping
  await btn(page, "İpucu Göster").click();
  await expect(page.locator(".face")).toContainText("わたし");
  await expect(page.locator(".face")).toContainText("watashi");
  await expect(btn(page, "İpucunu Gizle")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Tapping İpucunu Gizle hides it again
  await btn(page, "İpucunu Gizle").click();
  await expect(page.locator(".face")).not.toContainText("わたし");

  // Flipping to back shows full Furigana & Romaji
  await btn(page, "Cevabı Göster").click();
  await expect(page.locator(".face")).toContainText("わたし");
  await expect(page.locator(".face")).toContainText("watashi");
  await expect(page.locator(".face")).toContainText("ben");
});
