import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { selectLevel } from "./helpers";
import A1 from "../src/data/curriculum/A1";
import A2 from "../src/data/curriculum/A2";
import B1 from "../src/data/curriculum/B1";
import B2 from "../src/data/curriculum/B2";
import C1 from "../src/data/curriculum/C1";
import {
  advancedDecks,
  englishDecks,
  intermediateDecks,
  upperIntermediateDecks,
} from "../src/data/decks";
import type { Card } from "../src/data";
import type { Lesson } from "../src/modules/grammar/model";
import type { Story } from "../src/modules/reading/model";

const pack = <T>(id: string): T[] =>
  JSON.parse(readFileSync(`src/data/en/${id}.json`, "utf8"));
const nonempty = (value?: string) =>
  typeof value === "string" && !!value.trim();

test("English pack schemas, unique entries and complete Yol coverage", () => {
  const notes =
    /^(?:isim|fiil|sıfat|zarf|edat|zamir|bağlaç|sayı|özel isim|öbek fiil|zaman ifadesi|belirli artikel|belirsiz artikel)[.!]?$/iu;
  const ids = new Set<string>();
  const vocabulary = new Set<string>();
  function uniqueId(id: string) {
    expect(nonempty(id), id).toBe(true);
    expect(ids.has(id), id).toBe(false);
    ids.add(id);
  }
  const cards = new Map<string, Card[]>();
  const decks = {
    ...englishDecks,
    ...intermediateDecks,
    ...upperIntermediateDecks,
    ...advancedDecks,
  };
  for (const deck of Object.keys(decks)) {
    const rows = pack<Omit<Card, "id">>(deck);
    for (const card of rows) {
      const id = `${deck}/${card.front}`;
      uniqueId(id);
      expect(
        [card.front, card.meaning, card.example, card.translation].every(
          nonempty,
        ),
        id,
      ).toBe(true);
      if (Object.hasOwn(englishDecks, deck)) {
        expect(nonempty(card.hint), id).toBe(true);
      }
      const entry = [card.front, card.meaning!]
        .map((text) =>
          text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase(),
        )
        .join("\0");
      expect(vocabulary.has(entry), id).toBe(false);
      vocabulary.add(entry);
    }
    cards.set(
      deck,
      rows.map((card) => ({ ...card, id: `${deck}/${card.front}` })),
    );
  }
  const suffixes = ["", "_b1", "_b2", "_c1"];
  const lessons = suffixes.flatMap((suffix) =>
    pack<Lesson>("grammar" + suffix),
  );
  for (const lesson of lessons) {
    uniqueId(lesson.id);
    expect(
      [lesson.title, lesson.explanation, lesson.formula].every(nonempty),
      lesson.id,
    ).toBe(true);
    for (const example of lesson.examples) {
      expect(
        [example.text, example.translation].every(nonempty),
        lesson.id,
      ).toBe(true);
    }
    for (const exercise of lesson.exercises) {
      uniqueId(exercise.id);
      expect(exercise.id.startsWith(lesson.id + "/"), exercise.id).toBe(true);
      expect(
        [exercise.prompt, exercise.feedback].every(nonempty),
        exercise.id,
      ).toBe(true);
      switch (exercise.type) {
        case "fill":
          expect(exercise.sentence.text).toContain("___");
          expect(exercise.options).toHaveLength(4);
          expect(exercise.options.every(({ text }) => nonempty(text))).toBe(
            true,
          );
          expect(Number.isInteger(exercise.answer)).toBe(true);
          expect(exercise.options[exercise.answer], exercise.id).toBeDefined();
          break;
        case "build":
          expect(exercise.chips.every(({ text }) => nonempty(text))).toBe(true);
          expect([...exercise.order].sort((a, b) => a - b)).toEqual(
            exercise.chips.map((_, i) => i),
          );
          break;
        case "type":
          expect(nonempty(exercise.answer.text), exercise.id).toBe(true);
          expect(exercise.acceptedAnswers.every(nonempty)).toBe(true);
          break;
        default:
          throw new Error("Unknown exercise type in " + lesson.id);
      }
    }
  }
  const stories = suffixes.flatMap((suffix) => pack<Story>("stories" + suffix));
  for (const story of stories) {
    uniqueId(story.id);
    expect(
      [story.title, story.titleTr, story.readTime, story.contextTr].every(
        nonempty,
      ),
    ).toBe(true);
    for (const sentence of story.sentences) {
      expect(nonempty(sentence.ending), story.id).toBe(true);
      expect(nonempty(sentence.translationTr), story.id).toBe(true);
      expect(sentence.tokens.length, story.id).toBeGreaterThan(0);
      for (const token of sentence.tokens) {
        expect(
          [token.surface, token.meaningTr, token.note].every(nonempty),
          story.id,
        ).toBe(true);
        expect(token.note.trim(), `${story.id} · ${token.surface}`).not.toMatch(
          notes,
        );
      }
    }
    for (const question of story.questions) {
      expect(
        [question.promptTr, question.feedbackTr, ...question.optionsTr].every(
          nonempty,
        ),
      ).toBe(true);
      expect(Number.isInteger(question.answer)).toBe(true);
      expect(question.optionsTr[question.answer], story.id).toBeDefined();
      expect(
        story.sentences[question.evidence - 1],
        question.promptTr,
      ).toBeDefined();
    }
  }
  const pathCards: string[] = [];
  const pathLessons = new Set<string>();
  const pathStories: string[] = [];
  for (const [level, units] of [
    ["A1", A1],
    ["A2", A2],
    ["B1", B1],
    ["B2", B2],
    ["C1", C1],
  ] as const) {
    for (const unit of units) {
      const groups: { deck: string; first?: number; end?: number }[] = [
        unit,
        ...("extraCards" in unit ? (unit.extraCards ?? []) : []),
      ];
      for (const group of groups) {
        const prefix =
          level === "A1" || level === "A2" ? undefined : level.toLowerCase();
        expect(group.deck.match(/^(b1|b2|c1)_/)?.[1]).toBe(prefix);
        const slice =
          cards.get(group.deck)?.slice(group.first, group.end) ?? [];
        expect(slice.length, unit.title).toBeGreaterThanOrEqual(5);
        pathCards.push(...slice.map(({ id }) => id));
      }
      for (const id of unit.lessons) pathLessons.add(`en/${id}`);
      for (const id of unit.stories) {
        const story = stories.find((row) => row.id === `en/${id}`);
        expect(story?.level, id).toBe(level);
        pathStories.push(story!.id);
      }
    }
  }
  expect(pathCards.sort()).toEqual(
    [...cards.values()]
      .flat()
      .map(({ id }) => id)
      .sort(),
  );
  expect([...pathLessons].sort()).toEqual(lessons.map(({ id }) => id).sort());
  expect(pathStories.sort()).toEqual(stories.map(({ id }) => id).sort());
  for (const [level, deckLabels, lessonCount, storyCount, maxSentences] of [
    ["B2", upperIntermediateDecks, 12, 6, 10],
    ["C1", advancedDecks, 10, 5, 12],
  ] as const) {
    const suffix = "_" + level.toLowerCase();
    expect(Object.keys(deckLabels).flatMap((id) => cards.get(id)!).length).toBe(
      150,
    );
    const levelLessons = pack<Lesson>("grammar" + suffix);
    expect(levelLessons).toHaveLength(lessonCount);
    for (const lesson of levelLessons) {
      expect(lesson.examples.length).toBeGreaterThanOrEqual(2);
      expect(lesson.exercises.map(({ type }) => type).sort()).toEqual([
        "build",
        "fill",
        "fill",
        "type",
      ]);
    }
    const levelStories = pack<Story>("stories" + suffix);
    expect(levelStories).toHaveLength(storyCount);
    for (const story of levelStories) {
      expect(story.level).toBe(level);
      expect(story.sentences.length).toBeGreaterThanOrEqual(8);
      expect(story.sentences.length).toBeLessThanOrEqual(maxSentences);
      expect(story.questions).toHaveLength(3);
    }
  }
  const precache = readFileSync("dist/sw.js", "utf8");
  const assets = readdirSync("dist/assets");
  for (const filename of readdirSync("src/data/en")) {
    const name = filename.slice(0, -5);
    const built = assets.find(
      (file) =>
        file.startsWith(`${name}-`) &&
        file.endsWith(".json") &&
        readFileSync(`dist/assets/${file}`, "utf8") ===
          readFileSync(`src/data/en/${filename}`, "utf8"),
    );
    expect(built, filename).toBeDefined();
    expect(precache).toContain(`assets/${built}`);
  }
});

test("a first B1 visit offline opens a unit, lesson and interactive reading", async ({
  page,
  context,
}) => {
  const b1Requests = new Set<string>();
  page.on("request", (request) => {
    const file = new URL(request.url()).pathname.split("/").at(-1)!;
    if (/^(?:B1-|b1_|grammar_b1-|stories_b1-)/.test(file)) b1Requests.add(file);
  });
  await page.goto("./");
  await expect(page.getByText("Çevrimdışı kullanıma hazır")).toBeVisible({
    timeout: 20000,
  });
  await page.evaluate(() =>
    navigator.serviceWorker.ready.then(() => undefined),
  );
  expect(b1Requests.size).toBe(0);
  await context.setOffline(true);
  await page.reload();
  await selectLevel(page, "B1");
  const unit = page
    .locator(".unit")
    .filter({ has: page.getByRole("heading", { name: "İşte ilk haftalar" }) });
  await expect(page.locator(".unit")).toHaveCount(6);
  await expect(unit.locator(".station")).toHaveText([
    /Kelime.*30 kart/,
    /Dil bilgisi.*Present Perfect/,
    /Dil bilgisi.*Past Continuous/,
    /Mini hikâye.*Daha Sakin Bir Masa/,
    /Dinleme.*5 soru/,
    /Ünite Testi/,
  ]);
  expect(b1Requests.size).toBe(8);
  await unit.getByRole("button", { name: /Kelime/ }).click();
  await expect(page.locator(".face strong")).toHaveText("agenda");
  await page.getByRole("button", { name: "Turu bitir" }).click();
  await unit.getByRole("button", { name: /Present Perfect/ }).click();
  await page.getByRole("button", { name: "Alıştırmaya Başla" }).click();
  await page.getByRole("button", { name: "called", exact: true }).click();
  await expect(page.locator(".grammar-feedback")).toContainText("Doğru!");
  await page.getByRole("button", { name: "Yola dön", exact: true }).click();
  await unit.getByRole("button", { name: /Daha Sakin Bir Masa/ }).click();
  await expect(
    page.getByRole("heading", { name: "A Quieter Desk" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Rana joined the support team", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "bir ekibin parçası olmak",
  );
  await page.getByRole("button", { name: "Sözcük kartını kapat" }).click();
  for (const answer of [
    "Giriş kapısının sesini",
    "Orada bir görüşme yapmayı",
    "Görüşmelerini yeni masadan yapmaya başladı",
  ]) {
    await page.getByRole("button", { name: answer, exact: true }).click();
  }
  await expect(page.getByText("Hikâye tamamlandı! 3/3 doğru")).toBeVisible();
  await page
    .getByRole("button", { name: "Şimdilik bitir", exact: true })
    .click();
  await expect(unit).toContainText("1/6 adım");
  const silent = page.getByRole("button", { name: /Sessiz Metro Modu/ });
  if ((await silent.getAttribute("aria-pressed")) === "false")
    await silent.click();
  await expect(silent).toHaveAttribute("aria-pressed", "true");
  await unit.getByRole("button", { name: /Dinleme/ }).click();
  await page.getByRole("button", { name: "Kartlarla sessiz çalış" }).click();
  await expect(page.locator(".face strong")).toHaveText("agenda");
});

for (const [level, units, deckCount] of [
  ["B2", B2, 6],
  ["C1", C1, 5],
] as const) {
  test(`first ${level} visit and guided practice work offline`, async ({
    page,
    context,
  }) => {
    const suffix = level.toLowerCase();
    const requests = new Set<string>();
    page.on("request", (request) => {
      const file = new URL(request.url()).pathname.split("/").at(-1)!;
      if (/^(?:B2-|C1-|b2_|c1_|(?:grammar|stories)_(?:b2|c1)-)/.test(file))
        requests.add(file);
    });
    await page.goto("./");
    await expect(page.getByText("Çevrimdışı kullanıma hazır")).toBeVisible({
    timeout: 20000,
  });
    await page.evaluate(() =>
      navigator.serviceWorker.ready.then(() => undefined),
    );
    expect(requests.size).toBe(0);

    await context.setOffline(true);
    await page.reload();
    await selectLevel(page, level);
    const path = page.locator(".unit");
    await expect(path.locator("h2")).toHaveText(
      units.map(({ title }) => title),
    );
    for (const unit of await path.all()) {
      await expect(unit.locator(".station")).toHaveText([
        /Kelime.*kart/,
        /Dil bilgisi/,
        /Dil bilgisi/,
        /Mini hikâye/,
        /Dinleme/,
        /Ünite Testi/,
      ]);
    }
    expect(requests.size).toBe(deckCount + 3);
    expect(
      [...requests].every(
        (file) => file.startsWith(level + "-") || file.includes(suffix),
      ),
    ).toBe(true);

    const unit = path.first();
    const [firstCard] = pack<Card>(units[0].deck);
    const lesson = pack<Lesson>("grammar_" + suffix).find(
      ({ id }) => id === "en/" + units[0].lessons[0],
    )!;
    const [story] = pack<Story>("stories_" + suffix);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });

    await unit.getByRole("button", { name: /Kelime/ }).click();
    await expect(page.locator(".face strong")).toHaveText(firstCard.front);
    await button("Cevabı Göster").click();
    await button("İyi").click();
    await button("Turu bitir").click();
    await unit
      .getByRole("button", { name: "Dil bilgisi · " + lesson.title })
      .click();
    await button("Alıştırmaya Başla").click();
    for (const [index, exercise] of lesson.exercises.entries()) {
      if (exercise.type === "fill") {
        await button(exercise.options[exercise.answer].text).click();
      } else if (exercise.type === "build") {
        const bank = page.getByRole("group", { name: "Sözcükler" });
        for (const chip of exercise.order) {
          await bank
            .getByRole("button", {
              name: exercise.chips[chip].text,
              exact: true,
            })
            .click();
        }
        await button("Kontrol Et").click();
      } else {
        await page
          .getByRole("textbox", { name: "Cevabın" })
          .fill(exercise.answer.text);
        await button("Kontrol Et").click();
      }
      await expect(page.locator(".grammar-feedback")).toContainText("Doğru!");
      await button(
        index === lesson.exercises.length - 1 ? "Sonucu Gör" : "Devam Et",
      ).click();
    }
    await expect(page.getByText("4 / 4 doğru · %100 doğruluk")).toBeVisible();
    await button("Şimdilik bitir").click();

    await unit
      .getByRole("button", { name: "Mini hikâye · " + story.titleTr })
      .click();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: story.title }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    const token = story.sentences[0].tokens[0];
    await button(token.surface).click();
    await expect(page.getByRole("dialog")).toContainText(token.note);
    await button("Sözcük kartını kapat").click();
    for (const { answer, optionsTr } of story.questions)
      await button(optionsTr[answer]).click();
    await expect(page.getByText("Hikâye tamamlandı! 3/3 doğru")).toBeVisible();
    await button("Şimdilik bitir").click();
    await expect(unit).toContainText("2/6 adım");

    const silent = page.getByRole("button", { name: /Sessiz Metro Modu/ });
    if ((await silent.getAttribute("aria-pressed")) === "false")
      await silent.click();
    await unit.getByRole("button", { name: /Dinleme/ }).click();
    await page.reload();
    await button("Kartlarla sessiz çalış").click();
    await expect(page.locator(".face strong")).toHaveText(firstCard.front);

    await button("Turu bitir").click();
    await button("Ayarlar").click();
    const download = page.waitForEvent("download");
    await button("İlerlemeyi Yedekle (JSON İndir)").click();
    const filename = (await (await download).path())!;
    const backup = JSON.parse(readFileSync(filename, "utf8"));
    expect(backup).toMatchObject({
      version: 5,
      progress: { [units[0].deck + "/" + firstCard.front]: { reps: 1 } },
      grammar: {
        lessons: { [lesson.id]: { attempts: 4, correct: 4, completions: 1 } },
      },
      reading: { stories: { [story.id]: { completed: true, score: 3 } } },
    });
    const messages: string[] = [];
    page.on("dialog", async (dialog) => {
      messages.push(dialog.message());
      await dialog.accept();
    });
    await page.locator('input[type="file"]').setInputFiles(filename);
    await expect.poll(() => messages.at(-1)).toBe("Yedek geri yüklendi.");
  });
}
