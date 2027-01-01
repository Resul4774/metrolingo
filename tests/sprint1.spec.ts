import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Card } from "../src/data";
import type { Lesson } from "../src/modules/grammar/model";
import {
  btn,
  openDeckBrowser,
  openFreeToolsDrawer,
  openPracticeMode,
  pickPlacementOption,
  selectLevel,
  switchLang,
} from "./helpers";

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
  test(`compact 52px header, 3-tab nav, clutter removal & 0px overflow at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("./");
    await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
    await pickPlacementOption(page, "A1");

    // 1. Single-row ~52px header without theme button
    const headerBox = (await page.locator("header.topbar").boundingBox())!;
    expect(headerBox.height).toBeLessThanOrEqual(62);
    await expect(
      page.locator("header").getByRole("button", { name: /temaya geç/i }),
    ).toHaveCount(0);
    await expectZeroOverflow(page);

    // 2. Clean 3-tab bottom nav: Yol, Tekrar, Profil
    await expect(page.locator("nav button")).toHaveText([
      "Yol",
      "Tekrar",
      "Profil",
    ]);

    // 3. No competing Daily Hero card, no Destelerim dump, no Pratik tab on Yol
    await expect(page.getByText("Bugünkü Metro Seansın")).toHaveCount(0);
    await expect(page.getByText("Destelerim")).toHaveCount(0);
    await expect(btn(page, "Tura Başla")).toHaveCount(0);
    await expect(page.locator(".decks")).toHaveCount(0);

    // 4. Tekrar: calm review hub with collapsed Serbest Araçlar drawer at bottom
    await btn(page, "Tekrar").click();
    await expect(
      page.getByRole("heading", { name: "Zamanı Gelen Tekrarlar" }),
    ).toBeVisible();
    await expectZeroOverflow(page);

    // Expanding Serbest Araçlar -> deck browser with B1 filter & due badges
    await openDeckBrowser(page);
    const firstDeck = page.locator(".deck").first();
    await expect(firstDeck).toBeVisible();
    await expect(firstDeck.locator(".due-badge")).toContainText(
      /tekrar bekliyor/,
    );
    const filterBar = page.getByRole("group", { name: "Deste seviye filtresi" });
    await filterBar.getByRole("button", { name: "B1", exact: true }).click();
    await expect(page.locator(".deck-group-title")).toHaveText(["B1"]);
    await expectZeroOverflow(page);

    // 5. Free tools in EN & JP + DrawingBoard compact default
    await openPracticeMode(page, "Dinleme");
    await expect(page.getByText("Japonca çizime geç")).toHaveCount(0);
    await expectZeroOverflow(page);

    await switchLang(page, "jp");
    await openPracticeMode(page, "Kana");
    await expect(page.locator(".kana-modes button")).toHaveCount(3);
    await expectZeroOverflow(page);

    await openPracticeMode(page, "Çizim");
    await expect(page.locator(".drawing")).toHaveAttribute(
      "data-compact",
      "true",
    );
    await expectZeroOverflow(page);

    // Deck browser in JP hides redundant N5 Kelimeler duplicate deck
    await openDeckBrowser(page);
    await expect(page.getByText("N5 Kelimeler", { exact: true })).toHaveCount(0);
    await expect(page.getByText("N5 · Temel Fiiller")).toBeVisible();
    await expectZeroOverflow(page);

    // 6. Profil combines stats, placement switcher, and Settings (theme toggle)
    await btn(page, "Profil").click();
    await expect(btn(page, "Açık temaya geç")).toBeVisible();
    await expectZeroOverflow(page);
  });
}

test("Silent Metro Mode automatically substitutes a guided Listening step with silent Cloze matching", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");

  // Unlock up to the Dinleme & Gölgeleme step in A1 Unit 0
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
          state.completed = {
            ...state.completed,
            "en/A1/0/cards": true,
            "en/A1/0/cards-2": true,
            "en/A1/0/cards-3": true,
            "en/A1/0/cards-expansion-1": true,
            "en/A1/0/cards-expansion-2": true,
            "en/A1/0/en/to-be": true,
            "en/A1/0/en/present-simple": true,
            "en/A1/0/reflex": true,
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
  await expect(page.locator('[data-node-status="active"]')).toContainText(
    "Dinleme & Gölgeleme",
  );
  // Enable Silent Metro Mode -> clicking Dinleme & Gölgeleme automatically launches silent Cloze session!
  await btn(page, "Sessiz Metro Modu").click();
  await page.locator('[data-node-status="active"]').click();
  await expect(page.locator(".card-session")).toBeVisible();
  await expect(page.locator(".cloze-tag")).toHaveText("Boşluğu doldur");
});

test("Listening.tsx uses SPA navigation without full-page reload", async ({
  page,
}) => {
  await mockSpeech(page);
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");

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
  await pickPlacementOption(page, "A1");

  // 1. EN A1: 10 Kartlık Metro Turu never leaks B1/B2/C1 cards
  await openFreeToolsDrawer(page);
  await btn(page, "10 Kartlık Metro Turu").click();
  for (let i = 0; i < 10; i++) {
    const front = await page.locator(".face strong").innerText();
    expect(c1Cards.has(front), `Unexpected C1 card in A1 tour: ${front}`).toBe(
      false,
    );
    await btn(page, "Cevabı Göster").click();
    await btn(page, "İyi").click();
  }
  await btn(page, "Yola Dön").click();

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

  // 3. EN A1: Dinleme scopes to A1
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
  await btn(page, "Yol").click();
  await switchLang(page, "jp");
  await selectLevel(page, "N5");
  await openFreeToolsDrawer(page);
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

test("unified daily goal counts grammar, and due SRS cards launch from Tekrar", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");

  // Answer 1 grammar question (NOT a flashcard) -> daily goal must increment to 1
  await openPracticeMode(page, "Dil Bilgisi");
  await page.getByRole("button", { name: /To Be/ }).click();
  await btn(page, "Alıştırmaya Başla").click();
  await btn(page, "am").click();
  await btn(page, "Dil bilgisi derslerine dön").click();
  await btn(page, "Profil").click();
  await expect(
    page.getByRole("progressbar", { name: "Bugünkü metro hedefi" }),
  ).toHaveAttribute("value", "1");

  // Seed one due card and verify Tekrar shows 1-tap review button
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
  await btn(page, "Tekrar").click();
  await btn(page, "1 Kartı Şimdi Tekrar Et").click();
  await expect(page.locator(".face strong")).toHaveText("Good morning");
});

test("Japanese N5–N1 review card fronts hide Furigana & Romaji until İpucu Göster is tapped", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await switchLang(page, "jp");
  await selectLevel(page, "N5");

  await openDeckBrowser(page);
  await page.getByText("N5 · Temel Fiiller", { exact: true }).click();
  // Front hides Furigana & Romaji until "İpucu Göster" is tapped
  await expect(page.locator(".face strong")).toHaveText("起きる");
  await expect(page.locator(".face")).not.toContainText("おきる");
  await expect(page.locator(".face")).not.toContainText("okiru");

  await btn(page, "İpucu Göster").click();
  await expect(page.locator(".face")).toContainText("おきる");
  await expect(page.locator(".face")).toContainText("okiru");
  await expect(btn(page, "İpucunu Gizle")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await btn(page, "İpucunu Gizle").click();
  await expect(page.locator(".face")).not.toContainText("おきる");

  await btn(page, "Cevabı Göster").click();
  await expect(page.locator(".face")).toContainText("おきる");
  await expect(page.locator(".face")).toContainText("okiru");
});
