import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Lesson } from "../src/modules/grammar/model";
import type { Card } from "../src/data";
import type { Destination } from "../src/engine/session";
import {
  enableLightTheme,
  openPracticeMode,
  selectLevel,
  switchLang,
} from "./helpers";

const pack = <T>(name: string): T[] =>
  JSON.parse(readFileSync("src/data/jp/" + name + ".json", "utf8"));
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function draft(
  page: Page,
  target: Destination,
  fields: Record<string, unknown> = {},
) {
  const id = await page.evaluate(
    ({ target, fields }) => {
      const id = crypto.randomUUID();
      localStorage.setItem(
        "metro/0/jp/" + id,
        JSON.stringify({ ...target, id, fields }),
      );
      return id;
    },
    { target, fields },
  );
  await page.goto("." + target.path + "?run=" + id);
}
async function fit(page: Page, selector: string, count = 1) {
  await expect(page.locator(selector)).toHaveCount(count);
  await expect
    .poll(() =>
      page.locator(selector).evaluateAll((elements) => {
        const doc = document.documentElement;
        const limit =
          Math.min(
            visualViewport!.height,
            document.querySelector("nav")?.getBoundingClientRect().top ??
              innerHeight,
          ) - 12;
        const errors: string[] = [];
        if (
          doc.scrollHeight > innerHeight ||
          doc.scrollWidth > innerWidth ||
          scrollY
        )
          errors.push(
            "document " +
              doc.scrollWidth +
              "x" +
              doc.scrollHeight +
              " scroll " +
              scrollY,
          );
        for (const e of elements) {
          const { top, bottom, left, right, width, height } =
            e.getBoundingClientRect();
          if (
            bottom > limit ||
            top < 0 ||
            left < 0 ||
            right > innerWidth ||
            !height ||
            !width
          )
            errors.push(e.className + " " + [left, top, right, bottom, limit]);
          for (const [x, y] of [
            [left + width / 2, top + height / 2],
            [left + 9, top + 9],
            [right - 9, top + 9],
            [left + 9, bottom - 9],
            [right - 9, bottom - 9],
          ]) {
            if (!e.contains(document.elementFromPoint(x, y)))
              errors.push(e.className + " missed " + [x, y]);
          }
        }
        return errors;
      }),
    )
    .toEqual([]);
}
for (const [width, height] of [
  [360, 740],
  [390, 844],
])
  for (const light of [false, true]) {
    test.describe(width + " × " + height + (light ? " light" : " dark"), () => {
      test.describe.configure({ mode: "parallel" });
      test.use({
        viewport: { width, height },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 3,
        reducedMotion: light ? "reduce" : "no-preference",
      });
      test.beforeEach(async ({ page, context }) => {
        await page.goto("./");
        await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
        if (light) await enableLightTheme(page);
        await switchLang(page, "jp");
        await expect(page.getByRole("button", { name: /^Seviye:/ })).toBeVisible();
        await context.setOffline(true);
      });
      test("offline N2 and N1 flip and rate", async ({ page }) => {
        const cards = [
          ["n2", "他方"],
          ["n1", "更迭"],
        ].map(([level, word]) => ({
          ...pack<Card>(level).find((c) => c.front === word)!,
          id: level + "/" + word,
        }));
        await draft(page, {
          path: "/cards",
          title: "Kartlar",
          round: { name: "N2 · N1", cards },
        });
        for (const card of cards) {
          await expect(page.locator(".face strong")).toHaveText(card.front);
          await fit(page, ".card-dock .primary");
          await button(page, "Cevabı Göster").tap();
          await fit(page, ".ratings button", 4);
          expect(
            (await page.locator(".card-dock .silent-toggle").boundingBox())!
              .height,
          ).toBeLessThanOrEqual(50);
          await expect(page.locator(".face")).toContainText(card.translation);
          await button(page, "İyi").tap();
        }
        await expect(page.getByText("Tur tamamlandı!")).toBeVisible();
        await button(page, "Puanı geri al").tap();
        await expect(page.locator(".face strong")).toHaveText("更迭");
        await button(page, "Zor").tap();
        await button(page, "Ana sayfaya dön").tap();
        await expect(page.locator(".goal b")).toHaveText("2");
      });
      test("N1 fill, build, keyboard and composing Enter", async ({ page }) => {
        const lesson = pack<Lesson>("grammar_n1").find(
          (l) => l.id === "jp/n1-at-that-point",
        )!;
        const [fill, , build, type] = lesson.exercises;
        if (
          build.type !== "build" ||
          type.type !== "type" ||
          fill.type !== "fill"
        )
          throw Error();
        await draft(
          page,
          {
            path: "/grammar",
            title: lesson.title,
            step: "jp/N1/3/" + lesson.id,
            grammar: {
              kind: "lesson",
              title: lesson.title,
              turns: lesson.exercises.map((exercise) => ({ lesson, exercise })),
            },
          },
          { intro: false },
        );
        await fit(page, ".grammar-choices button", 4);
        for (let i = 0; i < 2; i++) {
          await page.locator(".grammar-choices button").first().tap();
          await fit(page, ".grammar-dock .primary");
          await button(page, "Devam Et").tap();
        }
        for (const id of build.order) {
          await page.locator(".grammar-bank button").nth(id).tap();
          await fit(page, ".grammar-actions button", 2);
        }
        await fit(page, ".grammar-built button", build.order.length);
        await button(page, "Kontrol Et").tap();
        await expect(page.locator(".grammar-feedback")).toContainText("Doğru!");
        await fit(page, ".grammar-dock .primary");
        await button(page, "Devam Et").tap();
        const input = page.getByLabel("Cevabın");
        await input.fill(type.answer.text);
        const keyboardHeight = Math.round(height * 0.6);
        if (light) {
          // Overlay keyboards leave the layout viewport at full height.
          await page.evaluate((h) => {
            Object.defineProperty(visualViewport!, "height", {
              configurable: true,
              value: h,
            });
            visualViewport!.dispatchEvent(new Event("resize"));
          }, keyboardHeight);
        } else await page.setViewportSize({ width, height: keyboardHeight });
        await fit(
          page,
          ".grammar-question p,#grammar-answer,.grammar-typing button",
          3,
        );
        await input.dispatchEvent("keydown", {
          key: "Enter",
          isComposing: true,
        });
        await expect(input).toBeEditable();
        await button(page, "Kontrol Et").tap();
        if (light)
          await page.evaluate(() => {
            Reflect.deleteProperty(visualViewport!, "height");
            visualViewport!.dispatchEvent(new Event("resize"));
          });
        else await page.setViewportSize({ width, height });
        await expect(page.locator(".grammar-feedback")).toContainText("Doğru!");
        await fit(page, ".grammar-dock .primary");
      });
      test("long listening choices and feedback keep playback and next in reach", async ({
        page,
      }) => {
        await page.addInitScript(() => {
          Object.defineProperty(speechSynthesis, "getVoices", {
            value: () => [{ lang: "ja-JP", localService: true, name: "local" }],
          });
        });
        const sentences = pack<{ sentences: { translationTr: string }[] }>(
          "stories_n1",
        )
          .flatMap((s) => s.sentences)
          .sort((a, b) => b.translationTr.length - a.translationTr.length);
        const options = sentences.slice(0, 4).map((s) => s.translationTr);
        const question = {
          prompt: { text: "橋を閉じるという決断", translation: options[0] },
          options,
        };
        await draft(
          page,
          { title: "Dinleme", path: "/listening" },
          { questions: [question, question], heard: true },
        );
        await fit(page, ".playback button", 2);
        await page.locator(".grammar-choices button").last().tap();
        await fit(page, ".playback button,.advance,.practice-notice", 4);
        await button(page, "Sonraki Soru").tap();
        await fit(page, ".playback button", 2);
      });
      test("offline path, writing tools, search and reading scale", async ({
        page,
      }) => {
        await selectLevel(page, "N1");
        const toggles = page.locator(".unit-toggle");
        await expect(toggles).toHaveCount(4);
        await expect(
          page.locator(".unit-toggle[aria-expanded=true]"),
        ).toHaveCount(1);
        await toggles.first().tap();
        await expect(page.locator(".station:visible")).toHaveCount(0);
        await button(page, "Aktif Üniteye Git").tap();
        await expect(page.locator(".station[aria-current]")).toBeInViewport({
          ratio: 1,
        });
        await button(page, "Çizim · 裁").tap();
        await expect(page.getByRole("combobox", { name: "Çizilecek karakter" })).toHaveCount(0);
        await fit(
          page,
          ".drawing-grid canvas,.drawing-tools button,.drawing-check button",
          6,
        );
        const canvas = page.locator(".drawing-grid canvas");
        expect((await canvas.boundingBox())!.x).toBeGreaterThanOrEqual(44);
        await canvas.tap();
        await fit(page, ".drawing-check button", 2);
        await button(page, "Geri Al").tap();
        await canvas.tap();
        await button(page, "Oldu").tap();
        await button(page, "Şimdilik bitir").tap();
        // Free drawing defaults to compact mode; expanding reveals Kanji search.
        await openPracticeMode(page, "Çizim");
        await expect(page.locator(".drawing")).toHaveAttribute(
          "data-compact",
          "true",
        );
        await page.getByRole("button", { name: /Değiştir/ }).tap();
        await button(page, "Kanji").tap();
        await page.getByRole("searchbox").fill("sairyou");
        await page
          .locator(".kanji-results button")
          .filter({ hasText: "裁" })
          .tap();
        await button(page, "Seçicileri gizle").tap();
        await fit(page, ".drawing-check button", 2);
        await button(page, "Tekrar").tap();
        await page.getByRole("searchbox").fill("更迭");
        await expect(page.locator(".deck")).toHaveCount(1);
        await openPracticeMode(page, "Okuma");
        await page.getByRole("searchbox").fill("Çatı bahçesi");
        await expect(page.locator(".story-tile")).toHaveCount(1);
        await page.locator(".story-tile").tap();
        await button(page, "A-").tap();
        const font = () =>
          page
            .locator(".story-line")
            .first()
            .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
        const small = await font();
        const sizes = await page
          .locator(".story-line rt")
          .evaluateAll((nodes) =>
            nodes.map((n) => parseFloat(getComputedStyle(n).fontSize)),
          );
        expect(sizes.length).toBeGreaterThan(0);
        expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
        await button(page, "A+").tap();
        expect(await font()).toBeGreaterThan(small);
      });
    });
  }
