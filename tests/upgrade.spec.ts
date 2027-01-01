import { test, expect, type Page } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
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
  await other.goto("./");
  await btn(page, "Tura Başla").click();
  await btn(page, "Cevabı Göster").click();
  await Promise.all([
    btn(page, "İyi").click(),
    btn(other, "Açık temaya geç").click(),
  ]);
  await expect(page.locator(".light")).toBeVisible();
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
  await btn(page, "Japonca (Kana–N1)").click();
  await expect(page.getByText(/Kanji çizimi paketi eksik/)).toBeVisible();
  await btn(page, "İngilizce (A1-C1)").click();
  await btn(page, "Tura Başla").click();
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
    "Yol",
    "Tekrar",
    "Pratik",
    "İlerleme",
    "Ayarlar",
  ]);
  await btn(page, "Kaldığın Yerden Devam Et").click();
  await btn(page, "Cevabı Göster").click();
  await btn(page, "İyi").click();
  await btn(page, "Cevabı Göster").click();
  const word = await page.locator(".face strong").innerText();
  await btn(page, "Turu bitir").click();
  await page.reload();
  await btn(page, "Kaldığın Yerden Devam Et").click();
  await expect(page.locator(".face strong")).toHaveText(word);
  await expect(btn(page, "İyi")).toBeVisible();
  await btn(page, "Turu bitir").click();
  await expect(page.locator(".goal b")).toHaveText("1");
  await btn(page, "B2").click();
  await expect(page.locator(".unit").first()).toContainText(
    "Vardiyayı devralmak",
  );
  await btn(page, "A2").click();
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
  await btn(page, "Japonca (Kana–N1)").click();
  await btn(page, "N4").click();
  await expect(
    page.getByRole("heading", { name: "İş ve okul planları" }),
  ).toBeVisible();
  await btn(page, "Pratik").click();
  for (const name of [
    "Hızlı Okuma",
    "Tuzak Harfler",
    "Dakuten",
    "Handakuten",
    "Birleşik Sesler",
    "Gerçek Kelime Okuma",
  ]) {
    await btn(page, name).click();
    await expect(page.locator(".glyph")).toHaveText(/^[ぁ-ヿ]+$/);
    await expect(page.locator(".grammar-choices button")).toHaveCount(4);
    await page.locator(".grammar-choices button").first().click();
    await btn(page, "Sonraki Soru").click();
    await btn(page, "Kana").click();
  }
  await btn(page, "Çizim").click();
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
  await btn(page, "Japonca (Kana–N1)").click();
  await btn(page, "Pratik").click();
  await btn(page, "Dinleme").click();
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

test("path completion, retry queue and v5 roundtrip", async ({ page }) => {
  await ready(page);
  await btn(page, "Kaldığın Yerden Devam Et").click();
  for (let i = 0; i < 10; i++) {
    await btn(page, "Cevabı Göster").click();
    await btn(page, i ? "İyi" : "Tekrar").click();
  }
  await expect(btn(page, "Takıldığın 1 kartı yeniden dene")).toBeVisible();
  await btn(page, "Ana sayfaya dön").click();
  await expect(page.locator(".hero")).toContainText("15 kart");
  await btn(page, "Kaldığın Yerden Devam Et").click();
  for (let i = 0; i < 15; i++) {
    await btn(page, "Cevabı Göster").click();
    await btn(page, "İyi").click();
  }
  await btn(page, "Ana sayfaya dön").click();
  await expect(page.locator(".hero")).toContainText("To Be");
  await btn(page, "Tekrar").click();
  await expect(
    page.getByText(/Takıldığın kartları yeniden dene/),
  ).toBeVisible();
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
  await btn(page, "Yol").click();
  await expect(page.locator(".station[aria-current=step]")).toContainText(
    "To Be",
  );
});
test("JP kana sound, timer, hints and reading token targets", async ({
  page,
}) => {
  await speech(page);
  await ready(page);
  await btn(page, "Japonca (Kana–N1)").click();
  await btn(page, "Pratik").click();
  await btn(page, "Ses-Harf Eşleştirme").click();
  await expect(page.locator(".grammar-choices button:disabled")).toHaveCount(4);
  await btn(page, "Dinle").click();
  await expect(page.locator(".grammar-choices button:enabled")).toHaveCount(4);
  await btn(page, "Kana").click();
  await btn(page, "Süresiz").click();
  await btn(page, "Hızlı Okuma").click();
  await expect(page.getByText(/saniye/)).toBeVisible();
  await btn(page, "Tekrar").click();
  await page.getByText("N5 Kelimeler", { exact: true }).click();
  await btn(page, "Cevabı Göster").click();
  await expect(page.locator(".face")).toContainText("わたしはがくせいです");
  await expect(page.locator(".face")).toContainText("Watashi wa gakusei desu");
  await btn(page, "Furigana · Açık").click();
  await btn(page, "Romaji · Açık").click();
  await expect(page.locator(".face")).not.toContainText("わたし");
  await expect(page.locator(".face")).not.toContainText("Watashi");
  await btn(page, "Turu bitir").click();
  for (const lang of ["Japonca (Kana–N1)", "İngilizce (A1-C1)"]) {
    await btn(page, lang).click();
    await btn(page, "Okuma").click();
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
