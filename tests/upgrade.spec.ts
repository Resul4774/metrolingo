import { test, expect, type Page } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { openPracticeMode, selectLevel, switchLang } from "./helpers";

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
  const other = await context.newPage();
  await other.goto("./settings");
  await btn(page, "Tekrar").click();
  await btn(page, "10 Kartlık Metro Turu").click();
  await btn(page, "Cevabı Göster").click();
  await Promise.all([
    btn(page, "İyi").click(),
    btn(other, "Açık temaya geç").click(),
  ]);
  await expect(page.locator(".light")).toBeVisible();
  await btn(other, "Bugün").click();
  await expect(other.locator(".goal b")).toHaveText("1");
  await btn(page, "Turu bitir").click();
  for (const p of [other, page]) {
    await p.reload();
    await expect(p.locator(".light .goal b")).toHaveText("1");
    await btn(p, "Ayarlar").click();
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
  await expect(page.getByText(/Kanji çizimi paketi eksik/)).toBeVisible();
  await switchLang(page, "en");
  await btn(page, "Tekrar").click();
  await btn(page, "10 Kartlık Metro Turu").click();
  await btn(page, "Cevabı Göster").click();
  await btn(page, "İyi").click();
  await btn(page, "Turu bitir").click();
  await btn(page, "Ayarlar").click();
  expect((await backup(page)).version).toBe(5);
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
  await btn(page, "Bugün").click();
  await btn(page, "Ayarlar").click();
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
  await btn(page, "Ayarlar").click();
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
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("nav button")).toHaveText([
    "Bugün",
    "Tekrar",
    "Pratik",
    "İlerleme",
  ]);
  await page.getByRole("button", { name: /^Seansa Başla/ }).click();
  await btn(page, "Cevabı Göster").click();
  await btn(page, "İyi").click();
  await btn(page, "Cevabı Göster").click();
  const word = await page.locator(".face strong").innerText();
  await btn(page, "Turu bitir").click();
  await page.reload();
  await btn(page, "Seansa Devam Et").click();
  await expect(page.locator(".face strong")).toHaveText(word);
  await expect(btn(page, "İyi")).toBeVisible();
  await btn(page, "Turu bitir").click();
  await expect(page.locator(".goal b")).toHaveText("1");
  await selectLevel(page, "B2");
  await expect(page.locator(".unit").first()).toContainText(
    "Vardiyayı devralmak",
  );
  await selectLevel(page, "A2");
  await expect(page.locator(".unit").first()).toContainText("İlk iş günüm");
  await page
    .locator(".unit")
    .first()
    .getByRole("button", { name: "Dil bilgisi · Geçmiş zaman", exact: true })
    .click();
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
  await btn(page, "Pratik").click();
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
  await page.goto("./settings");
  const old = await backup(page);
  old.version = 4;
  delete old.completed;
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

test("path completion, step chaining, retry queue and v5 roundtrip", async ({
  page,
}) => {
  await ready(page);
  await page
    .locator(".unit")
    .first()
    .getByRole("button", { name: /Kelime · Günlük Hayat · 10 kart/ })
    .click();
  // Rating card 0 "Tekrar" re-queues it at index 4 => 11 total turns before completion.
  let sawRequeue = false;
  for (let i = 0; i < 11; i++) {
    if (i === 4) {
      await expect(page.locator(".requeue-badge")).toBeVisible();
      sawRequeue = true;
    }
    await btn(page, "Cevabı Göster").click();
    await btn(page, i === 0 ? "Tekrar" : "İyi").click();
  }
  expect(sawRequeue).toBe(true);
  await expect(btn(page, "Takıldığın 1 kartı yeniden dene")).toBeVisible();
  // Step chaining advances directly to the next unit step (15 cards).
  await btn(page, "Sıradaki Adım").click();
  await expect(page.getByText("1 / 15")).toBeVisible();
  for (let i = 0; i < 15; i++) {
    await btn(page, "Cevabı Göster").click();
    await btn(page, "İyi").click();
  }
  await btn(page, "Şimdilik bitir").click();
  await expect(page.locator(".daily-hero")).toContainText("To Be");
  await btn(page, "Tekrar").click();
  await btn(page, "Ayarlar").click();
  const saved = await backup(page);
  expect(saved.completed["en/A1/0/cards"]).toBe(true);
  expect(saved.completed["en/A1/0/cards-2"]).toBe(true);
  const messages: string[] = [];
  page.on("dialog", (d) => {
    messages.push(d.message());
    void d.accept();
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "v5.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await expect.poll(() => messages.at(-1)).toContain("geri yüklendi");
  await btn(page, "Bugün").click();
  await expect(page.locator(".station[aria-current=step]")).toContainText(
    "To Be",
  );
});
test("JP kana sound, timer, hints and reading token targets", async ({
  page,
}) => {
  await speech(page);
  await ready(page);
  await switchLang(page, "jp");
  await btn(page, "Pratik").click();
  await page.getByRole("button", { name: /Ses-Harf Refleksi/ }).click();
  await expect(page.locator(".grammar-choices button:disabled")).toHaveCount(4);
  await btn(page, "Dinle").click();
  await expect(page.locator(".grammar-choices button:enabled")).toHaveCount(4);
  await openPracticeMode(page, "Kana");
  await page.getByText("Alıştırma seçenekleri").click();
  await btn(page, "Süresiz").click();
  await page.getByRole("button", { name: /Akıllı Kana Tekrarı/ }).click();
  await expect(page.getByText(/saniye/)).toBeVisible();
  await btn(page, "Tekrar").click();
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
