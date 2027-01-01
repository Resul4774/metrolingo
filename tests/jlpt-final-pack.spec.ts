import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { readFileSync } from "node:fs";
import { openPracticeMode, selectLevel, switchLang } from "./helpers";

const button = (page: Page | Locator, name: string) =>
  page.getByRole("button", { name, exact: true });

async function goOffline(page: Page, context: BrowserContext) {
  await page.goto("./");
  await expect(page.getByText("Çevrimdışı kullanıma hazır")).toBeVisible({
    timeout: 20000,
  });
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
}

const courses = [
  {
    level: "N3",
    units: 5,
    word: "担当",
    reading: "たんとう",
    kanji: "担",
    lessonPattern: /ことにする/,
    grammarAnswer: "ことにした",
    firstAnswer: "Mika’nın",
  },
  {
    level: "N2",
    units: 4,
    word: "稟議",
    reading: "りんぎ",
    kanji: "議",
    lessonPattern: /にもかかわらず/,
    grammarAnswer: "にもかかわらず",
    firstAnswer: "Kalite ölçütlerini karşılamadı.",
  },
  {
    level: "N1",
    units: 4,
    word: "決裁",
    reading: "けっさい",
    kanji: "裁",
    lessonPattern: /を余儀なくされる/,
    grammarAnswer: "を余儀なくされた",
    firstAnswer: "Köprünün yeniden açılacağı tarihi",
  },
];

for (const {
  level,
  units,
  word,
  reading,
  kanji,
  lessonPattern,
  grammarAnswer,
  firstAnswer,
} of courses) {
  test(`${level} loads its complete linear path on first visit offline`, async ({
    page,
    context,
  }) => {
    const requested = new Set<string>();
    page.on("request", (request) => {
      requested.add(new URL(request.url()).pathname.split("/").at(-1)!);
    });
    const advancedAssets = () =>
      [...requested].filter((name) =>
        /^(?:N[123]-|(?:n[123](?:_expansion)?|(?:grammar|stories|kanji_writing)_n[123])-)/.test(
          name,
        ),
      );

    await goOffline(page, context);
    await switchLang(page, "jp");
    expect(advancedAssets()).toEqual([]);
    await selectLevel(page, level);

    const sections = page.locator(".winding-unit");
    await expect(sections).toHaveCount(units);
    const suffix = level.toLowerCase();
    const packs = [
      level,
      suffix,
      `${suffix}_expansion`,
      `grammar_${suffix}`,
      `stories_${suffix}`,
      `kanji_writing_${suffix}`,
    ];
    expect(advancedAssets()).toHaveLength(packs.length);
    for (const pack of packs)
      expect(advancedAssets().some((name) => name.startsWith(pack + "-"))).toBe(
        true,
      );

    // Active Step 1 opens Teach-First Vocab & Kanji Lesson
    const first = sections.first();
    await first.locator('[data-node-status="active"]').click();
    await expect(page.locator(".teach-word")).toHaveText(word);
    await expect(page.locator(".teach-furigana")).toHaveText(reading);
    await button(page, "Yola dön").click();

    // Free tool access: grammar, reading and drawing.
    await openPracticeMode(page, "Dil Bilgisi");
    const firstLevelLesson = page
      .locator(".grammar-lessons button")
      .filter({ hasText: lessonPattern })
      .first();
    await firstLevelLesson.click();
    await button(page, "Alıştırmaya Başla").click();
    const choices = page.locator(".grammar-choices button");
    await expect(choices).toHaveCount(4);
    await choices.filter({ hasText: grammarAnswer }).click();
    await expect(page.locator(".grammar-feedback")).toContainText("Doğru!");
    await button(page, "Dil bilgisi derslerine dön").click();

    await openPracticeMode(page, "Okuma");
    await page
      .locator(".story-tile")
      .filter({ hasText: level })
      .first()
      .click();
    const token = page.locator(".story-token").first();
    await expect(token.locator("rt")).not.toBeEmpty();
    await expect(token.locator("[lang=ja-Latn]")).not.toBeEmpty();
    await token.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await button(page, "Sözcük kartını kapat").click();
    await button(page, firstAnswer).click();
    await expect(page.getByText("Doğru!", { exact: true })).toBeVisible();
    await button(page, "Hikâyelere dön").first().click();

    if (level === "N3") {
      // Verify all 450 Kanji across N5..N1 are accessible in DrawingBoard.
      await openPracticeMode(page, "Çizim");
      await page.getByRole("button", { name: /Değiştir/ }).click();
      const groups = page.getByRole("group", { name: "Karakter türü" });
      await button(groups, "Kanji").click();
      const levels = page.getByRole("group", { name: "Kanji seviyesi" });
      const picker = page.getByRole("combobox", { name: "Çizilecek karakter" });
      for (const [filter, count] of [
        ["N5", 80],
        ["N4", 130],
        ["N3", 105],
        ["N2", 80],
        ["N1", 55],
      ] as const) {
        await button(levels, filter).click();
        await expect(button(levels, filter)).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await expect(picker.locator("option")).toHaveCount(count);
      }
      for (const [filter, firstKana] of [
        ["Hiragana", "あ"],
        ["Katakana", "ア"],
      ]) {
        await button(groups, filter).click();
        await expect(page.locator(".drawing-guide")).toHaveText(firstKana);
      }
      expect(kanji).toBe("担");
    }
  });
}

async function downloadBackup(page: Page) {
  await button(page, "Profil").click();
  const download = page.waitForEvent("download");
  await button(page, "İlerlemeyi Yedekle (JSON İndir)").click();
  return JSON.parse(readFileSync(await (await download).path(), "utf8"));
}

test("v6 round-trips advanced Japanese progress offline without loading the courses", async ({
  page,
  context,
}) => {
  const requested: string[] = [];
  page.on("request", (request) => requested.push(request.url()));
  await goOffline(page, context);
  const backup = await downloadBackup(page);
  backup.lang = "jp";
  const schedule = {
    reps: 1,
    ease: 2.5,
    interval: 1,
    due: Date.now() + 86_400_000,
  };
  const lessons = ["jp/n3-decisions", "jp/n2-despite", "jp/n1-compelled"];
  const stories = ["jp/n3-handover", "jp/n2-delivery", "jp/n1-bridge"];
  for (const [index, { level, word, kanji }] of courses.entries()) {
    backup.progress[`${level.toLowerCase()}/${word}`] = schedule;
    backup.writing[kanji] = { attempts: 1, mastered: true };
    backup.grammar.lessons[lessons[index]] = {
      attempts: 4,
      correct: 3,
      completions: 1,
    };
    backup.grammar.mistakes[`${lessons[index]}/1`] = { misses: 1, streak: 0 };
    backup.reading.stories[stories[index]] = { completed: true, score: 2 };
    backup.completed[`jp/${level}/0/cards`] = true;
  }
  backup.progress["n1_expansion/見極める"] = schedule;
  backup.writing["懸"] = { attempts: 1, mastered: true };
  backup.completed["jp/N1/0/cards-expansion-1"] = true;
  backup.completed["jp/N1/0/roleplay"] = true;
  page.on("dialog", (dialog) => void dialog.accept());
  const restored = page.waitForEvent("dialog", {
    predicate: (dialog) => dialog.type() === "alert",
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "metrolingo-v6.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  expect((await restored).message()).toBe("Yedek geri yüklendi.");
  await page.reload();
  expect(await downloadBackup(page)).toMatchObject({
    version: 6,
    lang: "jp",
    progress: backup.progress,
    grammar: backup.grammar,
    reading: backup.reading,
    writing: backup.writing,
    completed: backup.completed,
  });
  expect(
    requested.filter((url) =>
      /\/(?:n[123](?:_expansion)?|(?:grammar|stories|kanji_writing)_n[123])-/.test(url),
    ),
  ).toEqual([]);
});
