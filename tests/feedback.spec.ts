import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { enableLightTheme, openPracticeMode, switchLang } from "./helpers";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function mockVibrate(page: Page) {
  await page.addInitScript(() => {
    const calls: (number | number[])[] = [];
    (window as unknown as { vibrateCalls: (number | number[])[] }).vibrateCalls =
      calls;
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: (pattern: number | number[]) => {
        calls.push(pattern);
        return true;
      },
    });
  });
}

async function vibrateCalls(page: Page) {
  return page.evaluate(
    () =>
      (window as unknown as { vibrateCalls: (number | number[])[] })
        .vibrateCalls,
  );
}

async function expectNoOverflow(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
}

for (const light of [false, true]) {
  test(`right/wrong feedback states and Settings haptics toggle work cleanly (${light ? "light" : "dark"})`, async ({
    page,
  }) => {
    await mockVibrate(page);
    await page.goto("./");
    await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
    if (light) {
      await enableLightTheme(page);
    }

    // 1. Settings haptics toggle defaults to enabled, persists, and respects backup/restore
    await button(page, "Ayarlar").click();
    const hapticsToggle = page.getByRole("button", {
      name: /^Titreşim Geri Bildirimi/,
    });
    await expect(hapticsToggle).toHaveAttribute("aria-pressed", "true");
    await expect(hapticsToggle).toContainText("Açık");
    await expectNoOverflow(page);

    // Disable haptics, reload, verify persistence and JSON backup
    await hapticsToggle.click();
    await expect(hapticsToggle).toHaveAttribute("aria-pressed", "false");
    await expect(hapticsToggle).toContainText("Kapalı");
    await page.reload();
    await expect(hapticsToggle).toHaveAttribute("aria-pressed", "false");
    const download = page.waitForEvent("download");
    await button(page, "İlerlemeyi Yedekle (JSON İndir)").click();
    const backup = JSON.parse(readFileSync(await (await download).path(), "utf8"));
    expect(backup.haptics).toBe(false);

    // Legacy v5 backup omitting `haptics` still restores cleanly and defaults to true
    const { haptics: _omit, ...legacyV5 } = backup;
    page.on("dialog", (dialog) => void dialog.accept());
    const restored = page.waitForEvent("dialog", {
      predicate: (dialog) => dialog.type() === "alert",
    });
    await page.locator("input[type=file]").setInputFiles({
      name: "legacy-v5.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(legacyV5)),
    });
    expect((await restored).message()).toBe("Yedek geri yüklendi.");
    await expect(hapticsToggle).toHaveAttribute("aria-pressed", "true");

    // 2. Grammar: Fill (wrong -> red + buzz), Fill (right -> green + tap), Build (wrong), Type (right)
    await openPracticeMode(page, "Dil Bilgisi");
    await page.getByRole("button", { name: /To Be/ }).click();
    await button(page, "Alıştırmaya Başla").click();
    await button(page, "is").click();
    await expect(page.locator(".grammar-question")).toHaveAttribute(
      "data-feedback",
      "incorrect",
    );
    await expect(
      page.locator('.grammar-choices button[data-mark="incorrect"] .feedback-badge'),
    ).toHaveText("✕");
    await expect(
      page.locator('.grammar-choices button[data-mark="correct"] .feedback-badge'),
    ).toHaveText("✓");
    await expect(page.locator('.grammar-feedback[data-mark="incorrect"]')).toBeVisible();
    await expectNoOverflow(page);
    expect((await vibrateCalls(page)).at(-1)).toEqual([35, 45, 35]);

    await button(page, "Devam Et").click();
    await button(page, "are").click();
    await expect(page.locator(".grammar-question")).toHaveAttribute(
      "data-feedback",
      "correct",
    );
    await expect(
      page.locator('.grammar-choices button[data-mark="correct"] .feedback-badge'),
    ).toHaveText("✓");
    await expect(page.locator('.grammar-feedback[data-mark="correct"]')).toBeVisible();
    await expectNoOverflow(page);
    expect((await vibrateCalls(page)).at(-1)).toBe(15);

    await button(page, "Devam Et").click();
    const bank = page.getByRole("group", { name: "Sözcükler" });
    for (const word of ["tired.", "not", "is", "She"]) {
      await bank.getByRole("button", { name: word, exact: true }).click();
    }
    await button(page, "Kontrol Et").click();
    await expect(page.locator('.grammar-built[data-mark="incorrect"]')).toBeVisible();
    await expect(
      page.locator('.grammar-built[data-mark="incorrect"] .feedback-badge'),
    ).toHaveText("✕");
    await expectNoOverflow(page);

    await button(page, "Devam Et").click();
    await page.getByLabel("Cevabın").fill("Are you ready?");
    await button(page, "Kontrol Et").click();
    await expect(page.locator('.grammar-typed-box[data-mark="correct"]')).toBeVisible();
    await expect(
      page.locator('.grammar-typed-box[data-mark="correct"] .feedback-badge'),
    ).toHaveText("✓");
    await expectNoOverflow(page);
    await button(page, "Dil bilgisi derslerine dön").click();

    // 3. Reading quiz: wrong + right state classes & badges
    await openPracticeMode(page, "Okuma");
    await page.getByRole("button", { name: /Morning Subway/ }).click();
    await button(page, "Altıda").click();
    await expect(page.locator('.story-question[data-feedback="incorrect"]')).toHaveCount(1);
    await expect(
      page.locator('.story-question button[data-result="incorrect"] .feedback-badge'),
    ).toHaveText("✕");
    await expect(
      page.locator('.story-question p.feedback-banner[data-mark="incorrect"]'),
    ).toBeVisible();
    await button(page, "Kitap okur.").click();
    await expect(page.locator('.story-question[data-feedback="correct"]')).toHaveCount(1);
    await expectNoOverflow(page);

    // 4. Kana & Drawing Board feedback states
    await button(page, "Hikâyelere dön").click();
    await switchLang(page, "jp");
    await openPracticeMode(page, "Kana");
    await page.getByRole("button", { name: /Akıllı Kana Tekrarı/ }).click();
    await page.locator(".grammar-choices button").first().click();
    await expect(page.locator(".kana-active")).toHaveAttribute(
      "data-feedback",
      /^(correct|incorrect)$/,
    );
    await expect(page.locator(".kana-active .feedback-banner")).toBeVisible();
    await expectNoOverflow(page);

    await openPracticeMode(page, "Çizim");
    const canvas = page.getByLabel("Japonca çizim alanı");
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + 90, box.y + 70);
    await page.mouse.up();
    await button(page, "Tekrar Et").click();
    await expect(page.locator(".drawing")).toHaveAttribute("data-feedback", "retry");
    await expect(page.locator(".drawing-grid")).toHaveAttribute("data-feedback", "retry");
    await expectNoOverflow(page);

    const box2 = (await canvas.boundingBox())!;
    await page.mouse.move(box2.x + 40, box2.y + 40);
    await page.mouse.down();
    await page.mouse.move(box2.x + 90, box2.y + 70);
    await page.mouse.up();
    await button(page, "Oldu").click();
    await expect(page.locator(".drawing")).toHaveAttribute("data-feedback", "correct");
    await expect(page.locator(".drawing-grid")).toHaveAttribute("data-feedback", "correct");
    await expectNoOverflow(page);

    // Turn off haptics and confirm no further vibrate calls fire
    await button(page, "Bugün").click();
    await button(page, "Ayarlar").click();
    await hapticsToggle.click();
    await expect(hapticsToggle).toHaveAttribute("aria-pressed", "false");
    const beforeDisabled = (await vibrateCalls(page)).length;
    await openPracticeMode(page, "Kana");
    await page.getByRole("button", { name: /Akıllı Kana Tekrarı/ }).click();
    await page.locator(".grammar-choices button").first().click();
    expect((await vibrateCalls(page)).length).toBe(beforeDisabled);
  });
}
