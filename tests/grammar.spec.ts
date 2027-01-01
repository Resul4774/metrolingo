import { test, expect, type Page } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { openPracticeMode, switchLang } from "./helpers";
import {
  isBuiltAnswer,
  isTypedAnswer,
  type Lesson,
} from "../src/modules/grammar/model";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const click = (page: Page, name: string) => button(page, name).click();
const lesson = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(name) });
const review = (page: Page, count: number) =>
  button(page, "Hatalı Soruları Tekrar Et " + count);
const pack = (lang: "en" | "jp", file: string): Lesson[] =>
  JSON.parse(readFileSync(`src/data/${lang}/${file}.json`, "utf8"));

test("dil bilgisi paketleri üretim önbelleğinde ve alıştırmalar geçerli", () => {
  const worker = readFileSync("dist/sw.js", "utf8");
  const bundles = readdirSync("dist/assets").filter((file) =>
    /^grammar(?:_b1)?-.*\.json$/.test(file),
  );
  expect(bundles).toHaveLength(3);
  const bundledPacks = bundles.map((file) => {
    expect(worker).toContain("assets/" + file);
    return JSON.parse(readFileSync("dist/assets/" + file, "utf8"));
  });
  const ids = new Set<string>();
  for (const [lang, file, count] of [
    ["en", "grammar", 16],
    ["en", "grammar_b1", 12],
    ["jp", "grammar", 12],
  ] as const) {
    const lessons = pack(lang, file);
    expect(bundledPacks).toContainEqual(lessons);
    expect(lessons).toHaveLength(count);
    for (const row of lessons) {
      ids.add(row.id);
      expect(row.examples).toHaveLength(3);
      expect(row.exercises).toHaveLength(4);
      expect(new Set(row.exercises.map((exercise) => exercise.type))).toEqual(
        new Set(["fill", "build", "type"]),
      );
      if (lang === "jp") {
        for (const example of row.examples) {
          expect(example.furigana).toBeTruthy();
          expect(example.romaji).toBeTruthy();
        }
      }
      for (const exercise of row.exercises) {
        ids.add(exercise.id);
        expect(exercise.feedback).toBeTruthy();
        if (exercise.type === "fill") {
          expect(
            new Set(exercise.options.map((option) => option.text)).size,
          ).toBe(4);
          expect(exercise.options[exercise.answer]).toBeDefined();
          expect(exercise.sentence.text).toContain("___");
        } else if (exercise.type === "build") {
          expect(exercise.order).toHaveLength(exercise.chips.length);
          expect(new Set(exercise.order).size).toBe(exercise.chips.length);
          expect(isBuiltAnswer(exercise, exercise.order)).toBe(true);
          expect(isBuiltAnswer(exercise, [...exercise.order].reverse())).toBe(
            false,
          );
          expect(isBuiltAnswer(exercise, exercise.order.slice(1))).toBe(false);
        } else {
          const { text, furigana, romaji } = exercise.answer;
          for (const valid of [
            text,
            furigana,
            romaji,
            ...exercise.acceptedAnswers,
          ].filter(Boolean)) {
            expect(
              isTypedAnswer(exercise, `  ${valid!.toUpperCase()} !!!  `, lang),
            ).toBe(true);
          }
          expect(isTypedAnswer(exercise, "???", lang)).toBe(false);
          expect(isTypedAnswer(exercise, text + "xyz", lang)).toBe(false);
        }
      }
    }
  }
  expect(ids.size).toBe(40 + 160);
});

test("ders bitirme, cümle kurma, yazma ve kalıcı hata tekrarı", async ({
  page,
  context,
}) => {
  const remoteRequests: string[] = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (
      ["https:", "http:"].includes(url.protocol) &&
      url.host !== "localhost:4173"
    ) {
      remoteRequests.push(request.url());
    }
  });
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await openPracticeMode(page, "Dil Bilgisi");
  await expect(page).toHaveURL(/\/grammar$/);
  await expect(review(page, 0)).toBeDisabled();
  await lesson(page, "To Be").click();
  await expect(page.locator(".grammar-intro li")).toHaveCount(3);
  await click(page, "Alıştırmaya Başla");
  await click(page, "is");
  await expect(page.locator(".grammar-feedback")).toContainText("I am ready.");
  await expect(page.locator(".grammar-feedback")).toContainText(
    "I öznesiyle am kullanılır.",
  );
  await click(page, "Devam Et");
  await click(page, "are");
  await click(page, "Devam Et");
  const bank = page.getByRole("group", { name: "Sözcükler" });
  const built = page.getByRole("group", { name: "Kurulan cümle" });
  await bank.getByRole("button", { name: "not", exact: true }).click();
  await built.getByRole("button", { name: "not", exact: true }).click();
  await expect(built.getByRole("button")).toHaveCount(0);
  await bank.getByRole("button", { name: "is", exact: true }).click();
  await click(page, "Temizle");
  await expect(built.getByRole("button")).toHaveCount(0);
  for (const word of ["She", "is", "not", "tired."]) {
    await bank.getByRole("button", { name: word, exact: true }).click();
  }
  await click(page, "Kontrol Et");
  await expect(page.locator(".grammar-feedback")).toContainText("Doğru!");
  await click(page, "Devam Et");
  await page.getByLabel("Cevabın").fill("  ARE   you, READY!!! ");
  await page.getByLabel("Cevabın").press("Enter");
  await expect(page.locator(".grammar-feedback")).toContainText("Doğru!");
  await click(page, "Sonucu Gör");
  await expect(
    page.getByRole("heading", { name: "Ders tamamlandı!" }),
  ).toBeVisible();
  await expect(page.getByText("3 / 4 doğru · %75 doğruluk")).toBeVisible();
  await click(page, "Derslere dön");
  await expect(lesson(page, "To Be")).toContainText("Tamamlandı");
  await expect(lesson(page, "To Be")).toContainText("%75 doğruluk");

  await context.setOffline(true);
  const offline = await context.newPage();
  await offline.goto("./grammar");
  await expect(lesson(offline, "To Be")).toContainText("Tamamlandı");
  for (let repetition = 0; repetition < 2; repetition++) {
    await review(offline, 1).click();
    await click(offline, "am");
    await click(offline, "Sonucu Gör");
    await click(offline, "Derslere dön");
    await offline.reload();
  }
  await expect(review(offline, 0)).toBeDisabled();
  await expect(lesson(offline, "To Be")).toContainText("%83 doğruluk");
  await click(offline, "Profil");
  const masteredDownload = offline.waitForEvent("download");
  await click(offline, "İlerlemeyi Yedekle (JSON İndir)");
  const masteredBackup = JSON.parse(
    readFileSync(await (await masteredDownload).path(), "utf8"),
  );
  expect(masteredBackup.grammar).toEqual({
    lessons: { "en/to-be": { attempts: 6, correct: 5, completions: 1 } },
    mistakes: { "en/to-be/1": { misses: 1, streak: 2 } },
  });
  await openPracticeMode(offline, "Dil Bilgisi");
  await click(offline, "5 Dakikalık Karma Alıştırma");
  await expect(offline.getByText("1 / 10", { exact: true })).toBeVisible();
  await click(offline, "Dil bilgisi derslerine dön");
  await switchLang(offline, "jp");
  await lesson(offline, "isim cümleleri").click();
  await expect(offline.locator(".grammar-intro li").first()).toContainText(
    "わたしはがくせいです。",
  );
  await expect(offline.locator(".grammar-intro li").first()).toContainText(
    "Watashi wa gakusei desu.",
  );
  await click(offline, "Furigana · Açık");
  await click(offline, "Romaji · Açık");
  await expect(offline.locator(".grammar-intro li").first()).not.toContainText(
    "わたしはがくせいです。",
  );
  await expect(offline.locator(".grammar-intro li").first()).not.toContainText(
    "Watashi wa gakusei desu.",
  );
  await click(offline, "Alıştırmaya Başla");
  await expect(offline.locator(".grammar-question")).toContainText(
    "私は学生___。",
  );
  await expect(offline.locator(".grammar-question [lang=ja-Latn]")).toHaveCount(
    0,
  );
  await click(offline, "です");
  await click(offline, "Devam Et");
  await click(offline, "じゃありません");
  await click(offline, "Devam Et");
  for (const word of ["私", "は", "学生", "です。"]) await click(offline, word);
  await click(offline, "Kontrol Et");
  await click(offline, "Devam Et");
  await offline.getByLabel("Cevabın").fill("わたしは いしゃじゃありません。");
  await click(offline, "Kontrol Et");
  await expect(offline.locator(".grammar-feedback")).toContainText("Doğru!");
  await click(offline, "Sonucu Gör");
  await expect(offline.getByText("4 / 4 doğru · %100 doğruluk")).toBeVisible();
  expect(remoteRequests).toEqual([]);
});

test("v1 IndexedDB ve JSON yedeği yükseltilir, v2 ilerlemesi geri yüklenir", async ({
  page,
}) => {
  const date = new Date();
  const today = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  const firstCard = JSON.parse(
    readFileSync("src/data/en/daily.json", "utf8"),
  )[0];
  const legacy = {
    version: 1,
    lang: "en",
    light: true,
    romaji: false,
    furigana: false,
    progress: {
      ["daily/" + firstCard.front]: {
        interval: 1,
        reps: 1,
        due: Date.now() + 86400000,
        ease: 2.5,
      },
    },
    history: { en: { [today]: 3 }, jp: {} },
  };
  await page.goto("./metro.svg");
  await page.evaluate(
    (state) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("MetroLingo", 1);
        open.onupgradeneeded = () =>
          open.result.createObjectStore("learning").put(state, "state");
        open.onsuccess = () => {
          open.result.close();
          resolve();
        };
        open.onerror = () => reject(open.error);
      }),
    legacy,
  );
  await page.goto("./profile");
  await expect(page.locator(".light")).toHaveCount(1);
  await expect(
    page.getByRole("progressbar", { name: "Bugünkü metro hedefi" }),
  ).toHaveAttribute("value", "3");
  const database = await page.evaluate(
    () =>
      new Promise<{ version: number; state: unknown }>((resolve, reject) => {
        const open = indexedDB.open("MetroLingo");
        open.onsuccess = () => {
          const db = open.result;
          const request = db
            .transaction("learning")
            .objectStore("learning")
            .get("state");
          request.onsuccess = () => {
            resolve({ version: db.version, state: request.result });
            db.close();
          };
          request.onerror = () => reject(request.error);
        };
        open.onerror = () => reject(open.error);
      }),
  );
  expect(database).toMatchObject({
    version: 6,
    state: {
      ...legacy,
      version: 6,
      grammar: { lessons: {}, mistakes: {} },
      reading: { stories: {}, vocabulary: { en: {}, jp: {} } },
      activity: legacy.history,
    },
  });
  await openPracticeMode(page, "Dil Bilgisi");
  await lesson(page, "To Be").click();
  await click(page, "Alıştırmaya Başla");
  await click(page, "is");
  await click(page, "Dil bilgisi derslerine dön");
  await expect(review(page, 1)).toBeEnabled();
  await click(page, "Profil");
  const pendingDownload = page.waitForEvent("download");
  await click(page, "İlerlemeyi Yedekle (JSON İndir)");
  const file = await (await pendingDownload).path();
  const backup = JSON.parse(readFileSync(file, "utf8"));
  expect(backup).toMatchObject({
    ...legacy,
    version: 6,
    grammar: {
      lessons: { "en/to-be": { attempts: 1, correct: 0, completions: 0 } },
      mistakes: { "en/to-be/1": { misses: 1, streak: 0 } },
    },
    reading: { stories: {}, vocabulary: { en: {}, jp: {} } },
    activity: { en: { [today]: 4 }, jp: {} },
  });
  page.on("dialog", (dialog) => dialog.accept());
  async function importBackup(value: unknown, message: string) {
    const imported = page.waitForEvent("dialog", {
      predicate: (dialog) => dialog.message() === message,
    });
    await page.locator("input[type=file]").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(value)),
    });
    await imported;
  }
  await importBackup(legacy, "Yedek geri yüklendi.");
  await openPracticeMode(page, "Dil Bilgisi");
  await expect(review(page, 0)).toBeDisabled();
  await click(page, "Profil");
  await importBackup(
    { ...backup, grammar: {} },
    "Bu dosya geçerli bir MetroLingo yedeği değil.",
  );
  await openPracticeMode(page, "Dil Bilgisi");
  await expect(review(page, 0)).toBeDisabled();
  await click(page, "Profil");
  const { reading: _reading, placement: _p, unlockedLevel: _u, ...phaseTwo } = backup;
  await importBackup({ ...phaseTwo, version: 2 }, "Yedek geri yüklendi.");
  await openPracticeMode(page, "Dil Bilgisi");
  await page.reload();
  await expect(review(page, 1)).toBeEnabled();
  await expect(lesson(page, "To Be")).toContainText("%0 doğruluk");
  await click(page, "Profil");
  await expect(
    page.getByRole("progressbar", { name: "Bugünkü metro hedefi" }),
  ).toHaveAttribute("value", "3");
});
