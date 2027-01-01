import { test, expect, type Page } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import {
  openDeckBrowser,
  openFreeToolsDrawer,
  openPracticeMode,
  pickPlacementOption,
  selectLevel,
  switchLang,
} from "./helpers";

const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

async function backup(p: Page) {
  const event = p.waitForEvent("download");
  await btn(p, "İlerlemeyi Yedekle (JSON İndir)").click();
  return JSON.parse(readFileSync(await (await event).path(), "utf8"));
}

async function ready(p: Page) {
  await p.goto("./");
  await p.getByText("Çevrimdışı kullanıma hazır").waitFor();
}

async function speech(p: Page, hold = false) {
  await p.addInitScript((hold) => {
    const engine = Object.assign(new EventTarget(), {
      getVoices: () =>
        ["en-US", "ja-JP"].map((lang) => ({
          name: lang,
          lang,
          localService: true,
        })),
      cancel() {},
      speak(u: SpeechSynthesisUtterance) {
        (window as any).last = u;
        if (!hold)
          setTimeout(
            () => u.onend?.(new Event("end") as SpeechSynthesisEvent),
            1,
          );
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        constructor(public text: string) {}
      },
    });
    Object.defineProperty(window, "speechSynthesis", { value: engine });
  }, hold);
}

test("all assets are precached exactly once", () => {
  const urls = Array.from(
    readFileSync("dist/sw.js", "utf8").matchAll(/url:"([^"]+)"/g),
    (m) => m[1],
  );
  expect(new Set(urls).size).toBe(urls.length);
  for (const file of readdirSync("dist/assets"))
    expect(urls).toContain("assets/" + file);
  expect(urls.some((s) => s.includes("sounds-"))).toBe(true);
});

test("concurrent theme and SM-2 changes survive both reloads", async ({
  page,
  context,
}) => {
  await ready(page);
  await pickPlacementOption(page, "A1");
  const other = await context.newPage();
  await other.goto("./profile");
  await openFreeToolsDrawer(page);
  await btn(page, "10 Kartlık Metro Turu").click();
  await btn(page, "Cevabı Göster").click();
  await Promise.all([
    btn(page, "İyi").click(),
    btn(other, "Açık temaya geç").click(),
  ]);
  await expect(page.locator(".light")).toBeVisible();
  await expect(
    other.getByRole("progressbar", { name: "Bugünkü metro hedefi" }),
  ).toHaveAttribute("value", "1");
  await btn(page, "Turu bitir").click();
  for (const p of [other, page]) {
    await p.reload();
    await btn(p, "Profil").click();
    await expect(p.locator(".light")).toBeVisible();
    await expect(
      p.getByRole("progressbar", { name: "Bugünkü metro hedefi" }),
    ).toHaveAttribute("value", "1");
    expect(
      (await backup(p)).progress["daily/Good morning"].due,
    ).toBeGreaterThan(Date.now());
  }
});

test("missing Japanese pack leaves English, settings and backups usable offline", async ({
  page,
  context,
}) => {
  await ready(page);
  await pickPlacementOption(page, "A1");
  await context.setOffline(true);
  expect(
    await page.evaluate(async () => {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const req of await cache.keys())
          if (/kanji_writing-/.test(req.url)) return cache.delete(req);
      }
    }),
  ).toBe(true);
  await page.reload();
  await switchLang(page, "jp");
  await pickPlacementOption(page, "N5");
  await expect(page.getByText(/Kanji çizimi paketi eksik/)).toBeVisible();
  await switchLang(page, "en");
  await openFreeToolsDrawer(page);
  await btn(page, "10 Kartlık Metro Turu").click();
  await btn(page, "Cevabı Göster").click();
  await btn(page, "İyi").click();
  await btn(page, "Turu bitir").click();
  await btn(page, "Profil").click();
  expect((await backup(page)).version).toBe(6);
});

test("hung voice times out, retries and skips without accepting stale events", async ({
  page,
}) => {
  await speech(page, true);
  await page.goto("./listening");
  await btn(page, "Dinlemeye Başla").click();
  await btn(page, "Dinle").click();
  await expect(btn(page, "Yeniden Dene")).toBeVisible({ timeout: 10000 });
  await btn(page, "Yeniden Dene").click();
  await expect(btn(page, "Sesi Atla")).toBeVisible({ timeout: 10000 });
  await btn(page, "Sesi Atla").click();
  await page.evaluate(() => (window as any).last.onend());
  await expect(page.getByText("2 / 5")).toBeVisible();
  await expect(page.locator(".grammar-choices button:disabled")).toHaveCount(4);
  await btn(page, "Profil").click();
  expect((await backup(page)).listening.en).toEqual({
    answered: 0,
    completed: 0,
    correct: 0,
  });
});

test("both meanings of by persist, exact repeats stay disabled", async ({
  page,
}) => {
  await page.goto("./reading");
  for (const [n, id] of [0, 1, 0].entries()) {
    await page.locator(".story-tile").nth(id).click();
    await btn(page, "by").click();
    if (n < 2) await btn(page, "Desteme Ekle").click();
    await expect(btn(page, "Kaydedildi")).toBeDisabled();
    await btn(page, "Sözcük kartını kapat").click();
    await page.goBack();
  }
  await btn(page, "Profil").click();
  const cards = Object.values(
    (await backup(page)).reading.vocabulary.en,
  ) as any[];
  expect(cards).toHaveLength(2);
  expect(new Set(cards.map((c) => c.meaning)).size).toBe(2);
});

test("offline curriculum, exact resume, lesson back and level slots", async ({
  page,
  context,
}) => {
  await ready(page);
  await pickPlacementOption(page, "A1");
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("nav button")).toHaveText([
    "Yol",
    "Tekrar",
    "Profil",
  ]);
  // Start active Step 1 (Teach-First VocabLesson) and advance to card 2, then exit and resume!
  await page.locator('[data-node-status="active"]').click();
  await expect(page.locator(".vocab-lesson-session")).toBeVisible();
  await btn(page, "Anladım").click();
  const secondWord = await page.locator(".teach-word").innerText();
  await btn(page, "Yola dön").click();
  await page.reload();
  await expect(page.locator(".start-callout")).toHaveText("DEVAM ET");
  await page.locator('[data-node-status="active"]').click();
  await expect(page.locator(".teach-word")).toHaveText(secondWord);
  await btn(page, "Yola dön").click();

  await selectLevel(page, "B2");
  await expect(page.locator(".winding-unit").first()).toContainText(
    "Vardiyayı devralmak",
  );
  await selectLevel(page, "A2");
  await expect(page.locator(".winding-unit").first()).toContainText(
    "İlk iş günüm",
  );
  await openPracticeMode(page, "Dil Bilgisi");
  await page.getByRole("button", { name: /Geçmiş zaman/ }).click();
  await btn(page, "Alıştırmaya Başla").click();
  await page.locator(".grammar-choices button").first().click();
  await expect(page.locator(".grammar-feedback")).toBeVisible();
  await page.reload();
  await expect(page.locator(".grammar-feedback")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".grammar-list")).toBeVisible();
});

test("Kana recognition, traps, voiced sounds, words and drawing fit 390 × 844", async ({
  page,
}) => {
  await ready(page);
  await switchLang(page, "jp");
  await selectLevel(page, "N4");
  await expect(
    page.getByRole("heading", { name: "İş ve okul planları" }),
  ).toBeVisible();
  await openPracticeMode(page, "Kana");
  // Mode 1: Akıllı Kana Tekrarı
  await page.getByRole("button", { name: /Akıllı Kana Tekrarı/ }).click();
  await expect(page.locator(".glyph")).toHaveText(/^[ぁ-ヿ]+$/);
  await expect(page.locator(".grammar-choices button")).toHaveCount(4);
  await page.locator(".grammar-choices button").first().click();
  await btn(page, "Sonraki Soru").click();
  await openPracticeMode(page, "Kana");

  // Mode 2: Grup Seçerek Çalış across groups
  for (const group of [
    "Tuzak Harfler",
    "Dakuten",
    "Handakuten",
    "Birleşik Sesler",
    "Gerçek Kelime Okuma",
  ]) {
    await page.getByLabel("Kana grubu").selectOption(group);
    await page.getByRole("button", { name: /Grup Seçerek Çalış/ }).click();
    await expect(page.locator(".glyph")).toHaveText(/^[ぁ-ヿ]+$/);
    await expect(page.locator(".grammar-choices button")).toHaveCount(4);
    await page.locator(".grammar-choices button").first().click();
    await btn(page, "Sonraki Soru").click();
    await openPracticeMode(page, "Kana");
  }
  await openPracticeMode(page, "Çizim");
  await aboveNav(page, "canvas");
  await aboveNav(page, ".drawing-check");
  expect(
    await page
      .locator("button:visible")
      .evaluateAll((bs) =>
        bs
          .filter((b) => b.clientWidth + 2 < 44 || b.clientHeight + 2 < 44)
          .map((b) => b.textContent),
      ),
  ).toEqual([]);
});

async function aboveNav(page: Page, selector: string) {
  await expect
    .poll(() =>
      page.locator(selector).evaluate((e) => {
        const r = e.getBoundingClientRect();
        return (
          r.top >= 0 &&
          r.bottom <=
            document.querySelector("nav")!.getBoundingClientRect().top &&
          document.documentElement.scrollWidth <= 390
        );
      }),
    )
    .toBe(true);
}

test("Japanese answer and advance remain above nav on all five questions", async ({
  page,
}) => {
  await speech(page);
  await ready(page);
  await switchLang(page, "jp");
  await openPracticeMode(page, "Dinleme");
  await btn(page, "Dinlemeye Başla").click();
  for (let i = 0; i < 5; i++) {
    await btn(page, "Dinle").click();
    await page.locator(".grammar-choices button").first().click();
    await aboveNav(page, ".practice-panel .practice-notice");
    await aboveNav(page, ".practice-panel>button:last-child");
    await btn(page, i === 4 ? "Sonucu Gör" : "Sonraki Soru").click();
  }
});

test("v4 restore migrates old vocabulary IDs with schedule and rejects invalid totals", async ({
  page,
}) => {
  await page.goto("./profile");
  const old = await backup(page);
  old.version = 4;
  delete old.completed;
  delete old.placement;
  delete old.unlockedLevel;
  const key = JSON.stringify(["reading", "en", "by", ""]);
  old.reading.vocabulary.en[key] = {
    id: key,
    front: "by",
    meaning: "yanında",
    hint: "kapının yanında",
    example: "by the door",
    translation: "kapının yanında",
  };
  old.progress[key] = { due: 99999999, interval: 6, reps: 2, ease: 2.4 };
  const messages: string[] = [];
  page.on("dialog", (d) => {
    messages.push(d.message());
    void d.accept();
  });
  const upload = () =>
    page.locator("input[type=file]").setInputFiles({
      name: "v4.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(old)),
    });
  await upload();
  await expect.poll(() => messages.at(-1)).toContain("geri yüklendi");
  const current = await backup(page);
  const id = Object.keys(current.reading.vocabulary.en)[0];
  expect(id).not.toBe(key);
  expect(current.progress[id]).toEqual(old.progress[key]);
  old.listening.en = { completed: 1, answered: 1, correct: 1 };
  await upload();
  await expect.poll(() => messages.at(-1)).toContain("5 yanıt");
  expect(await backup(page)).toEqual(current);
});

test("path completion, step unlocking, retry queue and v6 roundtrip", async ({
  page,
}) => {
  await ready(page);
  await pickPlacementOption(page, "A1");
  const dailyCards = JSON.parse(readFileSync("src/data/en/daily.json", "utf8")) as {
    front: string;
    meaning: string;
    translation: string;
  }[];
  const byFront = new Map(dailyCards.map((c) => [c.front, c.meaning]));
  const byMeaning = new Map(dailyCards.map((c) => [c.meaning, c.front]));
  const byTranslation = new Map(dailyCards.map((c) => [c.translation, c.front]));
  const norm = (s: string) =>
    s.toLowerCase().replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();

  // Complete Step 1 via Teach-First VocabLesson answering honestly (>= 70%)
  await page.locator('[data-node-status="active"]').click();
  for (let safety = 0; safety < 40; safety++) {
    if (
      await page.getByRole("heading", { name: "Ders tamamlandı!" }).isVisible()
    ) {
      break;
    }
    const choices = page.locator(".grammar-choices button");
    if ((await choices.count()) > 0 && (await choices.first().isEnabled())) {
      const heading = (
        await page.locator(".teach-quiz-card h1").innerText()
      ).trim();
      let expected: string | undefined;
      if (heading.includes("Boşluğa")) {
        const hint = (await page.locator(".cloze-hint").innerText()).trim();
        expected = byTranslation.get(hint);
      } else if (heading.includes("karşılığını")) {
        const meaning = (await page.locator(".teach-word").innerText()).trim();
        expected = byMeaning.get(meaning);
      } else {
        const front = (await page.locator(".teach-word").innerText()).trim();
        expected = byFront.get(front);
      }
      let clicked = false;
      if (expected) {
        const targetNorm = norm(expected);
        const count = await choices.count();
        for (let k = 0; k < count; k++) {
          const text = await choices.nth(k).innerText();
          if (norm(text) === targetNorm) {
            await choices.nth(k).click();
            clicked = true;
            break;
          }
        }
      }
      if (!clicked) await choices.first().click();
    }
    const dockBtn = page.locator(".dock .primary");
    const finishing = (await dockBtn.innerText()).includes("Dersi Tamamla");
    await dockBtn.click();
    if (finishing) {
      await expect(
        page.getByRole("heading", { name: "Ders tamamlandı!" }),
      ).toBeVisible();
      break;
    }
  }
  await expect(btn(page, "Sıradaki Adıma Geç")).toBeVisible();
  await btn(page, "Yola Dön").click();
  await expect(page.locator(".path-node").first()).toHaveAttribute(
    "data-node-status",
    "completed",
  );
  await expect(page.locator(".path-node").nth(1)).toHaveAttribute(
    "data-node-status",
    "active",
  );

  await btn(page, "Profil").click();
  const saved = await backup(page);
  expect(saved.version).toBe(6);
  expect(saved.completed["en/A1/0/cards"]).toBe(true);
  const messages: string[] = [];
  page.on("dialog", (d) => {
    messages.push(d.message());
    void d.accept();
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "v6.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await expect.poll(() => messages.at(-1)).toContain("geri yüklendi");
  await btn(page, "Yol").click();
  await expect(page.locator(".path-node").nth(1)).toHaveAttribute(
    "data-node-status",
    "active",
  );
});

test("JP kana sound, timer, hints and reading token targets", async ({
  page,
}) => {
  await speech(page);
  await ready(page);
  await switchLang(page, "jp");
  await openPracticeMode(page, "Kana");
  await page.getByRole("button", { name: /Ses-Harf Refleksi/ }).click();
  await expect(page.locator(".grammar-choices button:disabled")).toHaveCount(4);
  await btn(page, "Dinle").click();
  await expect(page.locator(".grammar-choices button:enabled")).toHaveCount(4);
  await openPracticeMode(page, "Kana");
  await page.getByText("Alıştırma seçenekleri").click();
  await btn(page, "Süresiz").click();
  await page.getByRole("button", { name: /Akıllı Kana Tekrarı/ }).click();
  await expect(page.getByText(/saniye/)).toBeVisible();
  await openDeckBrowser(page);
  await page.getByText("N5 · Günlük Hayat & Ev", { exact: true }).click();
  // Front hides Furigana & Romaji by default; back shows full Furigana & Romaji.
  await expect(page.locator(".face small, .face p")).toHaveCount(0);
  await btn(page, "Cevabı Göster").click();
  await expect(page.locator(".face [lang=ja-Latn]").first()).toBeVisible();
  await btn(page, "Furigana · Açık").click();
  await btn(page, "Romaji · Açık").click();
  await expect(page.locator(".face [lang=ja-Latn]")).toHaveCount(0);
  await btn(page, "Turu bitir").click();
  for (const lang of ["jp", "en"] as const) {
    await switchLang(page, lang);
    await openPracticeMode(page, "Okuma");
    await page.locator(".story-tile").first().click();
    await page.locator(".story-token").first().waitFor();
    expect(
      await page.locator(".story-token").evaluateAll((ts) => {
        const boxes = ts.map((t) => t.getBoundingClientRect());
        return boxes.every(
          (a, i) =>
            a.width >= 44 &&
            a.height >= 44 &&
            !boxes
              .slice(i + 1)
              .some(
                (b) =>
                  a.left < b.right &&
                  b.left < a.right &&
                  a.top < b.bottom &&
                  b.top < a.bottom,
              ),
        );
      }),
    ).toBe(true);
    await btn(page, "Hikâyelere dön").click();
  }
});
