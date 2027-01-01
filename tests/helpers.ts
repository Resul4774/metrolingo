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

export async function pickPlacementOption(page: Page, level: string) {
  const directLabels: Record<string, RegExp> = {
    A1: /Sıfırdan başlıyorum \(A1\)/,
    A2: /Temel bilgim var \(A2\)/,
    B1: /Orta seviye \(B1\)/,
    Kana: /Sıfırdan başlıyorum \(Hiragana ile başla\)/,
    N5: /Alfabeleri biliyorum \(N5'ten başla\)/,
    N4: /Temelim var \(N4'ten başla\)/,
  };
  if (directLabels[level]) {
    await page.getByRole("button", { name: directLabels[level] }).click();
    return;
  }
  if (level === "B2" || level === "C1") {
    await page.getByRole("button", { name: /İleri \(B2 \/ C1\)/ }).click();
    await page
      .locator(".onboarding-sublevels")
      .getByRole("button", { name: new RegExp(`^${level}\\b`) })
      .click();
    return;
  }
  if (level === "N3" || level === "N2" || level === "N1") {
    await page.getByRole("button", { name: /Orta \/ İleri \(N3\+ seç\)/ }).click();
    await page
      .locator(".onboarding-sublevels")
      .getByRole("button", { name: new RegExp(`^${level}\\b`) })
      .click();
  }
}

export async function ensureOnPath(page: Page, defaultLevel?: string) {
  const onboarding = page.locator(".onboarding-card");
  if (await onboarding.isVisible()) {
    const isJp = await onboarding
      .getByRole("heading", { name: /Japoncada/ })
      .isVisible();
    await pickPlacementOption(
      page,
      defaultLevel ?? (isJp ? "Kana" : "A1"),
    );
  }
}

export async function selectLevel(page: Page, level: string) {
  await page
    .locator(".onboarding-card, .linear-path, .profile-page")
    .first()
    .waitFor();
  const onboarding = page.locator(".onboarding-card");
  if (await onboarding.isVisible()) {
    await pickPlacementOption(page, level);
    await expect(page.locator(".linear-path")).toBeVisible();
    return;
  }
  const pill = page.getByRole("button", { name: /^Seviye:/ });
  if (await pill.isVisible()) {
    await pill.click();
    const sheet = page.getByRole("dialog", { name: "Seviyeler" });
    await expect(sheet).toBeVisible();
    const option = sheet.getByRole("button", {
      name: new RegExp(`^${level}\\b`),
    });
    if (await option.isEnabled()) {
      await option.click();
      await expect(sheet).toBeHidden();
      return;
    }
    await sheet.getByRole("button", { name: "Seviye seçimini kapat" }).click();
  }
  // Locked higher level -> change starting placement cleanly from Profil
  await btn(page, "Profil").click();
  await btn(page, "Başlangıç Seviyesini Değiştir / Sıfırla").click();
  await pickPlacementOption(page, level);
  await expect(page.locator(".linear-path")).toBeVisible();
}

export async function enableLightTheme(page: Page) {
  await btn(page, "Profil").click();
  await btn(page, "Açık temaya geç").click();
  await expect(page.locator(".light")).toHaveCount(1);
  await btn(page, "Yol").click();
}

export async function openFreeToolsDrawer(page: Page) {
  const drawer = page.locator(".free-tools-drawer");
  if (!(await drawer.isVisible())) {
    await btn(page, "Tekrar").click();
  }
  const isOpen = await drawer.evaluate((el) => (el as HTMLDetailsElement).open);
  if (!isOpen) {
    await drawer.locator("summary").click();
  }
}

export async function openDeckBrowser(page: Page) {
  await openFreeToolsDrawer(page);
  const browser = page.locator(".free-deck-browser");
  if (!(await browser.isVisible())) {
    await btn(page, "Tüm Destelere Göz At").click();
  }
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
    | "Çizim"
    | "Rol Yapma",
) {
  const switchBar = page.locator(".practice-switch");
  if (await switchBar.isVisible()) {
    await switchBar.getByRole("button", { name: mode, exact: true }).click();
    return;
  }
  await openFreeToolsDrawer(page);
  const labels: Record<typeof mode, RegExp> = {
    Dinleme: /^Dinleme$/,
    Refleks: /Refleksi$/,
    Gölgeleme: /^Gölgeleme$/,
    Okuma: /^Okuma$/,
    "Dil Bilgisi": /^Dil Bilgisi$/,
    Kana: /^Kana Atölyesi$/,
    Çizim: /^Çizim Tahtası$/,
    "Rol Yapma": /^Rol Yapma$/,
  };
  await page
    .locator(".free-tools-grid")
    .getByRole("button", { name: labels[mode] })
    .click();
}
