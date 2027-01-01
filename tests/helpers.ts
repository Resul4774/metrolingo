import { expect, type Page } from "@playwright/test";

export const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

export async function switchLang(page: Page, lang: "en" | "jp") {
  const trigger = page.getByRole("button", { name: /^Dil:/ });
  await trigger.click();
  await page
    .getByRole("menuitemradio", {
      name: lang === "jp" ? /Japonca/ : /İngilizce/,
    })
    .click();
}

export async function selectLevel(page: Page, level: string) {
  const pill = page.getByRole("button", { name: /^Seviye:/ });
  await pill.click();
  const sheet = page.getByRole("dialog", { name: "Seviye Seç" });
  await expect(sheet).toBeVisible();
  await sheet
    .getByRole("button", { name: new RegExp(`^${level}\\b`) })
    .click();
  await expect(sheet).toBeHidden();
}

export async function enableLightTheme(page: Page) {
  await btn(page, "Ayarlar").click();
  await btn(page, "Açık temaya geç").click();
  await expect(page.locator(".light")).toHaveCount(1);
  await btn(page, "Bugün").click();
}

export async function openPracticeMode(
  page: Page,
  mode:
    | "Dinleme"
    | "Refleks"
    | "Gölgeleme"
    | "Okuma"
    | "Dil Bilgisi"
    | "Kana"
    | "Çizim",
) {
  const switchBar = page.locator(".practice-switch");
  if (!(await switchBar.isVisible())) {
    await btn(page, "Pratik").click();
  }
  await switchBar.getByRole("button", { name: mode, exact: true }).click();
}
