import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { vocabularyId } from "../src/modules/reading/model";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function downloadBackup(page: Page) {
  await button(page, "Ayarlar").click();
  const download = page.waitForEvent("download");
  await button(page, "İlerlemeyi Yedekle (JSON İndir)").click();
  return JSON.parse(readFileSync(await (await download).path(), "utf8"));
}

async function restoreBackup(page: Page, backup: unknown) {
  const complete = page.waitForEvent("dialog", {
    predicate: (dialog) => dialog.type() === "alert",
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "metrolingo-v5.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  expect((await complete).message()).toBe("Yedek geri yüklendi.");
}

test("N5 and N4 load on demand, and a first offline N4 visit opens every step type", async ({
  page,
  context,
}) => {
  const requests = new Set<string>();
  page.on("request", (request) =>
    requests.add(new URL(request.url()).pathname.split("/").at(-1)!),
  );
  await page.goto("./");
  await expect(page.getByText("Çevrimdışı kullanıma hazır")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  expect(
    [...requests].filter((name) =>
      /^(?:n[45][-_.]|(?:grammar|stories|kanji_writing)_n[45]-)/.test(name),
    ),
  ).toEqual([]);

  await context.setOffline(true);
  await page.reload();
  await button(page, "Japonca (Kana–N1)").click();
  await button(page, "N5").click();
  const units = page.locator(".unit");
  await expect(units).toHaveCount(6);
  // Count every available lesson and story after opening the collapsed units.
  for (const unit of (await units.all()).slice(1))
    await unit.locator(".unit-toggle").click();
  await expect(units.last()).toContainText("Parkta bir gün");
  await expect(
    units.getByRole("button", { name: /Dil bilgisi ·/ }),
  ).toHaveCount(18);
  await expect(
    units.getByRole("button", { name: /Mini hikâye ·/ }),
  ).toHaveCount(12);
  expect(
    [...requests].filter((name) =>
      /^(?:N4-|n4-|(?:grammar|stories|kanji_writing)_n4-)/.test(name),
    ),
  ).toEqual([]);

  await button(page, "N4").click();
  const firstUnit = units.filter({
    has: page.getByRole("heading", { name: "İş ve okul planları" }),
  });
  await expect(firstUnit.locator(".station")).toHaveText([
    /Kelime · N4 · İş & Okul · 30 kart/,
    /Dil bilgisi · 普通形/,
    /Dil bilgisi · 〜なければならない/,
    /Mini hikâye · İlk sunum/,
    /Çizim · 会/,
    /Dinleme · 5 soru/,
    /Ünite Testi/,
  ]);
  await expect(units).toHaveCount(6);
  // Count every available lesson and story after opening the collapsed units.
  for (const unit of (await units.all()).slice(1))
    await unit.locator(".unit-toggle").click();
  await expect(
    units.getByRole("button", { name: /Dil bilgisi ·/ }),
  ).toHaveCount(14);
  await expect(
    units.getByRole("button", { name: /Mini hikâye ·/ }),
  ).toHaveCount(6);
  expect(
    [...requests].filter((name) =>
      /^(?:N4-|n4-|(?:grammar|stories|kanji_writing)_n4-)/.test(name),
    ),
  ).toHaveLength(5);

  await firstUnit.getByRole("button", { name: /Kelime/ }).click();
  await expect(page.locator(".face strong")).toHaveText("受付");
  await expect(page.locator(".face")).toContainText("うけつけ");
  await button(page, "Turu bitir").click();

  await firstUnit.getByRole("button", { name: /普通形/ }).click();
  await button(page, "Alıştırmaya Başla").click();
  await page
    .locator(".grammar-choices button")
    .filter({ hasText: "降る" })
    .click();
  await expect(page.locator(".grammar-feedback")).toContainText("Doğru!");
  await button(page, "Yola dön").click();

  await firstUnit.getByRole("button", { name: /İlk sunum/ }).click();
  const token = page.locator(".story-token").first();
  await expect(token.locator("rt")).toHaveText("げつようびにかいしゃで");
  await expect(token.locator("[lang=ja-Latn]")).toHaveText(
    "getsuyoubi ni kaisha de",
  );
  await button(page, "Furigana · Açık").click();
  await button(page, "Romaji · Açık").click();
  await expect(token.locator("rt, [lang=ja-Latn]")).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await token.click();
  await expect(page.getByRole("dialog")).toContainText("sunumun zamanını");
  await button(page, "Sözcük kartını kapat").click();
  for (const answer of [
    "İlk sunumu olduğu için",
    "Grafiği büyütmesini",
    "Müdür Emre’yi övdü.",
  ])
    await button(page, answer).click();
  await expect(page.getByText("Hikâye tamamlandı! 3/3 doğru")).toBeVisible();
  await button(page, "Yola dön").last().click();

  await firstUnit.getByRole("button", { name: /Çizim · 会/ }).click();
  const filter = page.getByRole("group", { name: "Kanji seviyesi" });
  await expect(
    filter.getByRole("button", { name: "N4", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  const picker = page.getByRole("combobox", { name: "Çizilecek karakter" });
  await expect(picker.locator("option")).toHaveCount(60);
  await expect(page.locator(".drawing-guide")).toHaveText("会");
  await filter.getByRole("button", { name: "N5", exact: true }).click();
  await expect(picker.locator("option")).toHaveCount(80);
  await expect(page.locator(".drawing-guide")).toHaveText("一");
  await filter.getByRole("button", { name: "N4", exact: true }).click();

  const canvas = page.getByLabel("Japonca çizim alanı");
  await canvas.scrollIntoViewIfNeeded();
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(bounds.x + 45, bounds.y + 45);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 80, bounds.y + 90);
  await page.mouse.up();
  await button(page, "Oldu").click();
  await expect(page.getByText(/会 tamam/)).toBeVisible();
  await button(page, "Yol").click();
  await expect(firstUnit).toContainText("2/7 adım");

  const silent = page.getByRole("button", { name: /Sessiz Metro Modu/ });
  if ((await silent.getAttribute("aria-pressed")) === "false")
    await silent.click();
  await firstUnit.getByRole("button", { name: /Dinleme/ }).click();
  await button(page, "Kartlarla sessiz çalış").click();
  await expect(page.locator(".face strong")).toHaveText("受付");
});

test("v5 restores legacy N5 schedules and round-trips new N4 results and annotated words offline", async ({
  page,
  context,
}) => {
  await page.goto("./");
  await expect(page.getByText("Çevrimdışı kullanıma hazır")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  page.on("dialog", (dialog) => void dialog.accept());
  const legacy = await downloadBackup(page);
  const schedule = {
    reps: 1,
    ease: 2.5,
    interval: 1,
    due: Date.now() + 86_400_000,
  };
  const oldTokenId = vocabularyId("jp", "に", undefined, "saatinde");
  legacy.lang = "jp";
  legacy.progress = { "n5/私": schedule, [oldTokenId]: schedule };
  legacy.grammar.lessons["jp/desu"] = {
    attempts: 4,
    correct: 4,
    completions: 1,
  };
  legacy.reading.stories["jp/train"] = { completed: true, score: 3 };
  legacy.reading.vocabulary.jp[oldTokenId] = {
    id: oldTokenId,
    front: "に",
    meaning: "saatinde",
    romaji: "ni",
    hint: "七時に “saat yedide” demek. Burada に saati gösteriyor.",
    example: "毎朝七時に家を出ます。",
    translation: "Her sabah saat yedide evden çıkarım.",
  };
  legacy.writing["一"] = { attempts: 2, mastered: true };
  legacy.completed["jp/N5/0/cards"] = true;
  await restoreBackup(page, legacy);

  await button(page, "Okuma").click();
  await page.getByRole("button", { name: /朝の電車/ }).click();
  await page
    .locator(".story-line")
    .first()
    .getByRole("button", { name: "に", exact: true })
    .click();
  await expect(button(page, "Kaydedildi")).toBeDisabled();
  await button(page, "Sözcük kartını kapat").click();
  await page
    .locator(".story-line")
    .nth(1)
    .getByRole("button", { name: "まで", exact: true })
    .click();
  await button(page, "Desteme Ekle").click();
  await expect(button(page, "Kaydedildi")).toBeDisabled();
  await button(page, "Sözcük kartını kapat").click();
  await button(page, "Hikâyelere dön").click();

  await page.getByRole("button", { name: /財布を落とした朝/ }).click();
  await page.locator(".story-token").first().click();
  await button(page, "Desteme Ekle").click();
  await expect(button(page, "Kaydedildi")).toBeDisabled();
  await button(page, "Sözcük kartını kapat").click();
  for (const answer of ["Şincuku’da", "Bir yolcu", "İç cebe"]) {
    await button(page, answer).click();
  }
  await expect(page.getByText("Hikâye tamamlandı! 3/3 doğru")).toBeVisible();

  const expanded = await downloadBackup(page);
  const legacyAnnotatedId = vocabularyId(
    "jp",
    "まで",
    undefined,
    "-e/-a kadar",
  );
  expect(expanded.reading.vocabulary.jp[legacyAnnotatedId]).toMatchObject({
    furigana: "まで",
    romaji: "made",
  });
  const newCardId = vocabularyId(
    "jp",
    "今朝、新宿で",
    "けさ、しんじゅくで",
    "bu sabah Şincuku’da",
  );
  const newCard = expanded.reading.vocabulary.jp[newCardId];
  expect(newCard).toMatchObject({
    front: "今朝、新宿で",
    furigana: "けさ、しんじゅくで",
    romaji: "kesa, shinjuku de",
    exampleKana: "けさ、しんじゅくでちかてつにのりかえました。",
    exampleRomaji: "kesa, shinjuku de chikatetsu ni norikaemashita.",
  });
  expanded.progress["n4/受付"] = schedule;
  expanded.progress["n5_expansion/起きる"] = schedule;
  expanded.writing["会"] = { attempts: 1, mastered: true };
  expanded.grammar.lessons["jp/n4-plain-thought"] = {
    attempts: 4,
    correct: 3,
    completions: 1,
  };
  expanded.grammar.mistakes["jp/n4-plain-thought/1"] = { misses: 1, streak: 0 };
  expanded.completed["jp/N4/0/draw"] = true;
  await restoreBackup(page, expanded);
  await page.reload();

  const restored = await downloadBackup(page);
  expect(restored).toMatchObject({
    version: 5,
    progress: expanded.progress,
    grammar: expanded.grammar,
    reading: expanded.reading,
    writing: expanded.writing,
    completed: expanded.completed,
  });
  expect(restored.reading.stories["jp/n4-lost-wallet"]).toEqual({
    completed: true,
    score: 3,
  });
});
