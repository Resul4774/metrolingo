import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { vocabularyId } from "../src/modules/reading/model";
import { openPracticeMode, selectLevel, switchLang } from "./helpers";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function downloadBackup(page: Page) {
  await button(page, "Profil").click();
  const download = page.waitForEvent("download");
  await button(page, "İlerlemeyi Yedekle (JSON İndir)").click();
  return JSON.parse(readFileSync(await (await download).path(), "utf8"));
}

async function restoreBackup(page: Page, backup: unknown) {
  const complete = page.waitForEvent("dialog", {
    predicate: (dialog) => dialog.type() === "alert",
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "metrolingo-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  expect((await complete).message()).toBe("Yedek geri yüklendi.");
}

test("N5 and N4 load on demand offline, and N4 exposes all Japanese pedagogical stages", async ({
  page,
  context,
}) => {
  const requests = new Set<string>();
  page.on("request", (request) =>
    requests.add(new URL(request.url()).pathname.split("/").at(-1)!),
  );
  await page.goto("./");
  await expect(page.getByText("Çevrimdışı kullanıma hazır")).toBeVisible({
    timeout: 20000,
  });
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
  await switchLang(page, "jp");
  await button(page, "Profil").click();
  const stats = page.getByRole("region", { name: "Japonca Kana–N1" });
  await expect(stats.getByText("0 / 1592", { exact: true })).toBeVisible();
  await expect(stats.getByText("0 / 450", { exact: true })).toBeVisible();
  await expect(stats.getByText("0 / 14", { exact: true })).toBeVisible();
  expect([...requests].some((name) => name.startsWith("n5_daily_expansion-"))).toBe(false);
  await button(page, "Yol").click();
  await selectLevel(page, "N5");
  const units = page.locator(".winding-unit");
  await expect(units).toHaveCount(6);
  await expect(units.last()).toContainText("Parkta bir gün");
  expect([...requests].some((name) => name.startsWith("n5_daily_expansion-"))).toBe(true);
  expect(
    [...requests].filter((name) =>
      /^(?:N4-|n4(?:_expansion)?-|(?:grammar|stories|kanji_writing)_n4-)/.test(name),
    ),
  ).toEqual([]);

  await selectLevel(page, "N4");
  const firstUnit = units.filter({
    has: page.getByRole("heading", { name: "İş ve okul planları" }),
  });
  await expect(units).toHaveCount(6);
  const firstUnitLabels = await firstUnit.locator(".path-node").allInnerTexts();
  expect(firstUnitLabels.some((t) => /Kelime & Kanji/.test(t))).toBe(true);
  expect(firstUnitLabels.some((t) => /普通形/.test(t))).toBe(true);
  expect(firstUnitLabels.some((t) => /なければならない/.test(t))).toBe(true);
  expect(firstUnitLabels.some((t) => /Refleks|Çekim/.test(t))).toBe(true);
  expect(firstUnitLabels.some((t) => /İlk sunum/.test(t))).toBe(true);
  expect(firstUnitLabels.some((t) => /Dinleme & Gölgeleme/.test(t))).toBe(true);
  expect(firstUnitLabels.some((t) => /Ünite Sınavı/.test(t))).toBe(true);

  expect(
    [...requests].filter((name) =>
      /^(?:N4-|n4(?:_expansion)?-|(?:grammar|stories|kanji_writing)_n4-)/.test(name),
    ),
  ).toHaveLength(6);
  expect([...requests].some((name) => name.startsWith("n4_expansion-"))).toBe(true);

  // Active Step 1 opens Teach-First Vocab & Kanji Lesson on 受付 with full reading shown during Teach!
  await firstUnit.locator('[data-node-status="active"]').click();
  await expect(page.locator(".teach-word")).toHaveText("受付");
  await expect(page.locator(".teach-furigana")).toHaveText("うけつけ");
  await button(page, "Yola dön").click();

  // Grammar & Interactive Reading offline
  await openPracticeMode(page, "Dil Bilgisi");
  await page.getByRole("button", { name: /普通形/ }).click();
  await expect(page.locator(".tr-parallel-note")).toContainText(
    "Türkçe ek mantığı",
  );
  await button(page, "Alıştırmaya Başla").click();
  await page
    .locator(".grammar-choices button")
    .filter({ hasText: "降る" })
    .click();
  await expect(page.locator(".grammar-feedback")).toContainText("Doğru!");
  await button(page, "Dil bilgisi derslerine dön").click();

  await openPracticeMode(page, "Okuma");
  await page.getByRole("button", { name: /İlk sunum/ }).click();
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
});

test("v5 backup migrates cleanly and v6 round-trips N4 results and annotated words offline", async ({
  page,
  context,
}) => {
  await page.goto("./");
  await expect(page.getByText("Çevrimdışı kullanıma hazır")).toBeVisible({
    timeout: 20000,
  });
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  page.on("dialog", (dialog) => void dialog.accept());
  const raw = await downloadBackup(page);
  const { placement: _p, unlockedLevel: _u, ...legacy } = raw;
  legacy.version = 5;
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

  await openPracticeMode(page, "Okuma");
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
  expanded.completed["jp/N4/0/cards"] = true;
  await restoreBackup(page, expanded);
  await page.reload();

  const restored = await downloadBackup(page);
  expect(restored).toMatchObject({
    version: 6,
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
