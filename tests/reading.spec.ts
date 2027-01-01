import { test, expect, type Page } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import type { Story } from "../src/modules/reading/model";
import { openPracticeMode, switchLang } from "./helpers";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("all story packs have complete content and are precached by Workbox", () => {
  const worker = readFileSync("dist/sw.js", "utf8");
  const files = readdirSync("dist/assets").filter((name) =>
    /^stories(?:_b1)?-.*\.json$/.test(name),
  );
  expect(files).toHaveLength(3);
  const cachedPacks = files.map((name) => {
    expect(worker).toContain("assets/" + name);
    return JSON.parse(readFileSync("dist/assets/" + name, "utf8"));
  });
  const ids = new Set<string>();
  for (const [lang, file, levels, count, min, max] of [
    ["en", "stories", ["A1", "A2"], 12, 6, 8],
    ["en", "stories_b1", ["B1"], 6, 8, 10],
    ["jp", "stories", ["N5"], 8, 6, 8],
  ] as const) {
    const stories: Story[] = JSON.parse(
      readFileSync(`src/data/${lang}/${file}.json`, "utf8"),
    );
    expect(cachedPacks).toContainEqual(stories);
    expect(stories).toHaveLength(count);
    for (const story of stories) {
      expect(story.id).toMatch(new RegExp(`^${lang}/`));
      ids.add(story.id);
      expect(levels).toContain(story.level);
      for (const value of [
        story.title,
        story.titleTr,
        story.contextTr,
        story.readTime,
      ]) {
        expect(value.trim()).toBeTruthy();
      }
      expect(story.sentences.length).toBeGreaterThanOrEqual(min);
      expect(story.sentences.length).toBeLessThanOrEqual(max);
      for (const sentence of story.sentences) {
        expect(sentence.translationTr).toBeTruthy();
        expect(sentence.tokens.length).toBeGreaterThan(0);
        for (const token of sentence.tokens) {
          expect(token.surface).toBeTruthy();
          expect(token.meaningTr).toBeTruthy();
          expect(token.note).toBeTruthy();
          if (lang === "jp") {
            expect(token.romaji).toBeTruthy();
            if (/\p{Script=Han}/u.test(token.surface))
              expect(token.reading).toBeTruthy();
          }
        }
      }
      expect(story.questions).toHaveLength(3);
      for (const question of story.questions) {
        expect(question.promptTr).toBeTruthy();
        expect(question.feedbackTr).toBeTruthy();
        expect(question.optionsTr).toHaveLength(3);
        expect(new Set(question.optionsTr).size).toBe(3);
        expect(question.optionsTr[question.answer]).toBeTruthy();
      }
    }
  }
  expect(ids.size).toBe(26);
});

test("offline reader, translation controls, saved SM-2 card, and quiz", async ({
  page,
  context,
}) => {
  const remote: string[] = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (
      ["http:", "https:"].includes(url.protocol) &&
      url.origin !== "http://localhost:4173"
    ) {
      remote.push(request.url());
    }
  });
  await page.goto("./");
  await expect(page.getByText("Çevrimdışı kullanıma hazır")).toBeVisible();
  await context.setOffline(true);
  await page.goto("./reading");
  await expect(button(page, "Pratik")).toHaveAttribute("aria-current", "page");
  await expect(button(page, "Okuma")).toHaveAttribute("aria-pressed", "true");
  const subway = page.getByRole("button", { name: /Morning Subway/ });
  await expect(page.getByRole("button", { name: /朝の電車/ })).toHaveCount(0);
  await subway.click();
  const translation = page.getByText("Mia her sabah metroya biner.", {
    exact: true,
  });
  await expect(translation).toBeHidden();
  await button(page, "1. cümle çevirisini göster").click();
  await expect(translation).toBeVisible();
  await button(page, "Tüm Çevirileri Göster").click();
  await expect(
    page.getByText("Merkez İstasyonu’nda iner.", { exact: true }),
  ).toBeVisible();
  await button(page, "Tüm Çevirileri Gizle").click();
  await expect(translation).toBeHidden();

  const token = button(page, "subway");
  await token.tap();
  await expect(token).toHaveAttribute("data-selected", "true");
  const sheet = page.getByRole("dialog", { name: "subway" });
  await expect(sheet.getByText("metro", { exact: true })).toBeVisible();
  await expect(sheet.getByText(/metroya/)).toBeVisible();
  await button(page, "Desteme Ekle").tap();
  await expect(button(page, "Kaydedildi")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(token).toBeFocused();
  await token.tap();
  await expect(button(page, "Kaydedildi")).toBeDisabled();
  await button(page, "Sözcük kartını kapat").tap();

  await button(page, "Altıda").tap();
  await expect(page.getByText(/Bir daha bakalım.*“At seven”/)).toBeVisible();
  await button(page, "Kitap okur.").tap();
  await expect(page.getByText(/Doğru!.*Reads a book/)).toBeVisible();
  await button(page, "Merkez İstasyonu’nda").tap();
  await expect(page.getByText("Hikâye tamamlandı! 2/3 doğru")).toBeVisible();
  await button(page, "Hikâyelere dön").click();
  await expect(subway).toContainText("Tamamlandı · 2/3 doğru");
  await page.reload();
  await expect(subway).toContainText("Tamamlandı · 2/3 doğru");

  await button(page, "Tekrar").tap();
  const deck = page.getByRole("button", { name: /Okumadan Kaydedilenler/ });
  await expect(deck).toContainText("1 kart");
  await deck.tap();
  await button(page, "Cevabı Göster").tap();
  await expect(page.locator(".face")).toContainText("subway");
  await expect(page.locator(".face")).toContainText(
    "Mia takes the subway every morning.",
  );
  await expect(page.locator(".face h2")).toHaveText("metro");
  await button(page, "İyi").tap();
  await expect(page.getByText("Tur tamamlandı!")).toBeVisible();
  await button(page, "Ana sayfaya dön").tap();
  await switchLang(page, "jp");
  await expect(deck).toHaveCount(0);
  await openPracticeMode(page, "Okuma");
  await expect(subway).toHaveCount(0);
  await page.getByRole("button", { name: /朝の電車/ }).tap();
  const line = page.locator(".story-line").nth(2);
  await expect(line.getByText("でんしゃ", { exact: true })).toBeVisible();
  await expect(line.getByText("densha", { exact: true })).toBeVisible();
  await button(page, "Furigana · Açık").tap();
  await button(page, "Romaji · Açık").tap();
  await expect(line.getByText("でんしゃ", { exact: true })).toHaveCount(0);
  await expect(line.getByText("densha", { exact: true })).toHaveCount(0);
  await line.getByRole("button", { name: "電車", exact: true }).tap();
  await expect(
    page.getByRole("dialog").getByText("tren", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("dialog").locator("rt, [lang=ja-Latn]"),
  ).toHaveCount(0);
  expect(remote).toEqual([]);
});

test("migrates v2 IndexedDB and round-trips reading and SM-2 data after restoring v2", async ({
  page,
}) => {
  const phaseTwo = {
    version: 2,
    lang: "en",
    light: true,
    romaji: true,
    furigana: false,
    progress: {},
    history: { en: {}, jp: {} },
    grammar: {
      lessons: { "en/to-be": { attempts: 4, correct: 4, completions: 1 } },
      mistakes: {},
    },
  };
  await page.goto("./metro.svg");
  await page.evaluate(
    (legacy) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("MetroLingo", 2);
        open.onupgradeneeded = () =>
          open.result.createObjectStore("learning").put(legacy, "state");
        open.onsuccess = () => {
          open.result.close();
          resolve();
        };
        open.onerror = () => reject(open.error);
      }),
    phaseTwo,
  );
  await page.goto("./reading");
  await expect(page.locator(".light")).toBeVisible();
  const subway = page.getByRole("button", { name: /Morning Subway/ });
  await subway.click();
  await button(page, "subway").click();
  await button(page, "Desteme Ekle").click();
  await expect(button(page, "Kaydedildi")).toBeDisabled();
  await button(page, "Sözcük kartını kapat").click();
  await button(page, "Yedide").click();
  await button(page, "Kitap okur.").click();
  await button(page, "Merkez İstasyonu’nda").click();
  await expect(page.getByText("Hikâye tamamlandı! 3/3 doğru")).toBeVisible();
  await button(page, "Tekrar").click();
  const deck = page.getByRole("button", { name: /Okumadan Kaydedilenler/ });
  await deck.click();
  await button(page, "Cevabı Göster").click();
  await button(page, "İyi").click();
  await button(page, "Ana sayfaya dön").click();
  await button(page, "Ayarlar").click();

  const downloaded = page.waitForEvent("download");
  await button(page, "İlerlemeyi Yedekle (JSON İndir)").click();
  const backup = JSON.parse(
    readFileSync(await (await downloaded).path(), "utf8"),
  );
  expect(backup).toMatchObject({
    version: 5,
    grammar: phaseTwo.grammar,
    reading: { stories: { "en/subway": { completed: true, score: 3 } } },
  });
  const [id] = Object.keys(backup.reading.vocabulary.en);
  expect(backup.reading.vocabulary.en[id]).toMatchObject({
    front: "subway",
    meaning: "metro",
  });
  expect(backup.progress[id]).toMatchObject({ reps: 1, interval: 1 });

  page.on("dialog", (dialog) => dialog.accept());
  async function restore(state: unknown) {
    const imported = page.waitForEvent("dialog", {
      predicate: (dialog) => dialog.message() === "Yedek geri yüklendi.",
    });
    await page.locator("input[type=file]").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(state)),
    });
    await imported;
  }
  await restore(phaseTwo);
  await openPracticeMode(page, "Okuma");
  await expect(subway).not.toContainText("Tamamlandı");
  await button(page, "Tekrar").click();
  await expect(deck).toHaveCount(0);
  await button(page, "Ayarlar").click();
  await restore(backup);
  await openPracticeMode(page, "Okuma");
  await page.reload();
  await expect(subway).toContainText("Tamamlandı · 3/3 doğru");
  await button(page, "Tekrar").click();
  await expect(deck).toContainText("1 kart · 1 öğrenildi");
  await openPracticeMode(page, "Dil Bilgisi");
  await expect(page.getByRole("button", { name: /To Be/ })).toContainText(
    "Tamamlandı",
  );
});
