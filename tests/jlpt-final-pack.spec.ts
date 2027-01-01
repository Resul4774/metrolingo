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
    cards: 24,
    word: "担当",
    reading: "たんとう",
    kanji: "担",
    exampleReading: "ふたん",
    exampleRomaji: "futan",
    grammarAnswer: "ことにした",
    firstAnswer: "Mika’nın",
  },
  {
    level: "N2",
    units: 4,
    cards: 25,
    word: "稟議",
    reading: "りんぎ",
    kanji: "議",
    exampleReading: "ぎだい",
    exampleRomaji: "gidai",
    grammarAnswer: "にもかかわらず",
    firstAnswer: "Kalite ölçütlerini karşılamadı.",
  },
  {
    level: "N1",
    units: 4,
    cards: 20,
    word: "決裁",
    reading: "けっさい",
    kanji: "裁",
    exampleReading: "さいりょう",
    exampleRomaji: "sairyou",
    grammarAnswer: "を余儀なくされた",
    firstAnswer: "Köprünün yeniden açılacağı tarihi",
  },
];

for (const {
  level,
  units,
  cards,
  word,
  reading,
  kanji,
  exampleReading,
  exampleRomaji,
  grammarAnswer,
  firstAnswer,
} of courses) {
  test(`${level} loads its complete path on first visit offline`, async ({
    page,
    context,
  }) => {
    const requested = new Set<string>();
    page.on("request", (request) => {
      requested.add(new URL(request.url()).pathname.split("/").at(-1)!);
    });
    const advancedAssets = () =>
      [...requested].filter((name) =>
        /^(?:N[123]-|(?:n[123]|(?:grammar|stories|kanji_writing)_n[123])-)/.test(
          name,
        ),
      );

    await goOffline(page, context);
    await switchLang(page, "jp");
    await expect(page.locator(".unit").first()).toBeVisible();
    expect(advancedAssets()).toEqual([]);
    await selectLevel(page, level);

    const sections = page.locator(".unit");
    await expect(sections).toHaveCount(units);
    for (const section of await sections.all()) {
      await expect(section.locator(".station")).toHaveText([
        new RegExp(`Kelime · ${level} · .* · ${cards} kart`),
        /Dil bilgisi ·/,
        /Dil bilgisi ·/,
        /Mini hikâye ·/,
        /Çizim ·/,
        /Dinleme · 5 soru/,
        /Ünite Testi/,
      ]);
    }
    const suffix = level.toLowerCase();
    const packs = [
      level,
      suffix,
      `grammar_${suffix}`,
      `stories_${suffix}`,
      `kanji_writing_${suffix}`,
    ];
    expect(advancedAssets()).toHaveLength(packs.length);
    for (const pack of packs)
      expect(advancedAssets().some((name) => name.startsWith(pack + "-"))).toBe(
        true,
      );

    const first = sections.first();
    await first.getByRole("button", { name: /Kelime ·/ }).click();
    await expect(page.locator(".face strong")).toHaveText(word);
    // Front hides reading by default; 1-tap "İpucu Göster" reveals it.
    await expect(page.locator(".face")).not.toContainText(reading);
    await button(page, "İpucu Göster").click();
    await expect(page.locator(".face")).toContainText(reading);
    await button(page, "Turu bitir").click();

    await first
      .getByRole("button", { name: /Dil bilgisi ·/ })
      .first()
      .click();
    await button(page, "Alıştırmaya Başla").click();
    const choices = page.locator(".grammar-choices button");
    await expect(choices).toHaveCount(4);
    await choices.filter({ hasText: grammarAnswer }).click();
    await expect(page.locator(".grammar-feedback")).toContainText("Doğru!");
    await button(page, "Yola dön").click();

    await first.getByRole("button", { name: /Mini hikâye ·/ }).click();
    const token = page.locator(".story-token").first();
    await expect(token.locator("rt")).not.toBeEmpty();
    await expect(token.locator("[lang=ja-Latn]")).not.toBeEmpty();
    await token.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await button(page, "Sözcük kartını kapat").click();
    await button(page, firstAnswer).click();
    await expect(page.getByText("Doğru!", { exact: true })).toBeVisible();
    await button(page, "Yola dön").first().click();

    await first.getByRole("button", { name: /Çizim ·/ }).click();
    // Guided drawing from Yol hides type/level/dropdown selectors.
    await expect(page.getByRole("group", { name: "Kanji seviyesi" })).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "Çizilecek karakter" })).toHaveCount(0);
    await expect(page.locator(".drawing-guide")).toHaveText(kanji);
    const meta = page.locator(".drawing-meta");
    await expect(meta.locator("rt")).toHaveText(exampleReading);
    await expect(meta.locator("[lang=ja-Latn]")).toHaveText(exampleRomaji);
    await button(page, "Furigana · Açık").click();
    await button(page, "Romaji · Açık").click();
    await expect(meta.locator("rt, [lang=ja-Latn]")).toHaveCount(0);

    if (level === "N3") {
      // Verify full level & group pickers in free drawing (expanding compact default).
      await openPracticeMode(page, "Çizim");
      await page.getByRole("button", { name: /Değiştir/ }).click();
      const groups = page.getByRole("group", { name: "Karakter türü" });
      await button(groups, "Kanji").click();
      const levels = page.getByRole("group", { name: "Kanji seviyesi" });
      const picker = page.getByRole("combobox", { name: "Çizilecek karakter" });
      for (const [filter, count] of [
        ["N5", 80],
        ["N4", 60],
        ["N3", 40],
        ["N2", 35],
        ["N1", 30],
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
    }
    await button(page, "Bugün").click();
    const silent = page.getByRole("button", { name: /Sessiz Metro Modu/ });
    if ((await silent.getAttribute("aria-pressed")) === "false")
      await silent.click();
    await first.getByRole("button", { name: /Dinleme ·/ }).click();
    await button(page, "Kartlarla sessiz çalış").click();
    await expect(page.locator(".face strong")).toHaveText(word);
    await button(page, "Turu bitir").click();
    await first.getByRole("button", { name: "Ünite Testi" }).click();
    await expect(page.getByText(/Ünite Testi ·/)).toBeVisible();
  });
}

async function downloadBackup(page: Page) {
  await button(page, "Ayarlar").click();
  const download = page.waitForEvent("download");
  await button(page, "İlerlemeyi Yedekle (JSON İndir)").click();
  return JSON.parse(readFileSync(await (await download).path(), "utf8"));
}

test("v5 round-trips advanced Japanese progress offline without loading the courses", async ({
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
    backup.completed[`jp/${level}/0/draw`] = true;
  }
  page.on("dialog", (dialog) => void dialog.accept());
  const restored = page.waitForEvent("dialog", {
    predicate: (dialog) => dialog.type() === "alert",
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "metrolingo-v5.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  expect((await restored).message()).toBe("Yedek geri yüklendi.");
  await page.reload();
  expect(await downloadBackup(page)).toMatchObject({
    version: 5,
    lang: "jp",
    progress: backup.progress,
    grammar: backup.grammar,
    reading: backup.reading,
    writing: backup.writing,
    completed: backup.completed,
  });
  expect(
    requested.filter((url) =>
      /\/(?:n[123]|(?:grammar|stories|kanji_writing)_n[123])-/.test(url),
    ),
  ).toEqual([]);
});
