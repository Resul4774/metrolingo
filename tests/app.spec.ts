import { test, expect } from "@playwright/test";
import { review, streak } from "../src/engine/srs";
import { readFileSync, readdirSync } from "node:fs";
import {
  openDeckBrowser,
  openFreeToolsDrawer,
  pickPlacementOption,
  switchLang,
} from "./helpers";

test("SM-2 ve günlük seri", () => {
  const a = review(undefined, 4, 0),
    b = review(a, 5, 0),
    c = review(b, 4, 0);
  expect([a.interval, b.interval, c.interval]).toEqual([1, 6, 16]);
  expect(review(c, 1, 0)).toMatchObject({ reps: 0, due: 60000 });
  expect(
    streak({ "2026-12-31": 5, "2027-01-01": 2 }, new Date(2027, 0, 2)),
  ).toBe(2);
});

test("3092 kart ve önbellek kapsamı", () => {
  const sw = readFileSync("dist/sw.js", "utf8");
  const sizes: Record<string, number> = {
    n5: 60,
    n5_expansion: 190,
    n5_daily_expansion: 150,
    n4: 180,
    n4_expansion: 180,
    n3: 120,
    n3_expansion: 160,
    n2: 100,
    n2_expansion: 150,
    n1: 80,
    n1_expansion: 130,
    hiragana: 46,
    katakana: 46,
    daily: 50,
    travel: 40,
    work: 40,
    shopping: 40,
    time: 40,
    feelings: 40,
    a1_expansion: 75,
    a2_expansion: 75,
    b1_phrasal: 30,
    b1_workplace: 30,
    b1_opinions: 30,
    b1_idioms: 30,
    b1_problems: 30,
    b1_expansion: 200,
    b2_leadership: 25,
    b2_coordination: 25,
    b2_collocations: 25,
    b2_debate: 25,
    b2_idioms: 25,
    b2_recovery: 25,
    b2_expansion: 225,
    c1_precision: 30,
    c1_executive: 30,
    c1_idioms: 30,
    c1_collocations: 30,
    c1_rhetoric: 30,
    c1_expansion: 225,
  };
  let count = 0;
  for (const file of readdirSync("dist/assets")) {
    expect(sw).toContain("assets/" + file);
    if (
      file.endsWith(".json") &&
      !/^(?:(?:grammar|stories)(?:_b[12]|_c1|_n[1-5])?|kanji_writing(?:_n[1-5])?|sounds|contrast_drills|roleplays)-/.test(
        file,
      )
    ) {
      const rows = JSON.parse(readFileSync("dist/assets/" + file, "utf8"));
      expect(new Set(rows.map((r: any) => r.front)).size).toBe(rows.length);
      expect(rows.length).toBe(sizes[file.split("-")[0]]);
      count += rows.length;
    }
  }
  expect(count).toBe(3092);
  for (const file of [
    "index.html",
    "manifest.webmanifest",
    "icon-192.png",
    "icon-512.png",
    "metro.svg",
  ])
    expect(sw).toContain(file);
});

test("çevrimdışı tur, ayarlar ve yedek", async ({ page, context }) => {
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");
  await context.setOffline(true);
  await page.reload();
  await openFreeToolsDrawer(page);
  await click("10 Kartlık Metro Turu");
  // Rotating [Tekrar, Zor, İyi, Kolay] over 10 turns hits Tekrar at i=0 (re-queued at 4),
  // i=4 (the same card re-queued a 2nd time at 8), and i=8 (capped at 2 requeues) => 12 total turns.
  // Answer the 2 re-queued turns with "İyi"; daily goal must stay 10 (zero double-counting).
  for (let i = 0; i < 10; i++) {
    await click("Cevabı Göster");
    await click(["Tekrar", "Zor", "İyi", "Kolay"][i % 4]);
  }
  for (let i = 0; i < 2; i++) {
    await click("Cevabı Göster");
    await click("İyi");
  }
  await click("Yola Dön");
  await page.reload();
  await click("Profil");
  await expect(
    page.getByRole("progressbar", { name: "Bugünkü metro hedefi" }),
  ).toHaveAttribute("value", "10");

  await switchLang(page, "jp");
  await openDeckBrowser(page);
  await page.locator(".decks").getByText("Hiragana", { exact: true }).click();
  await click("Romaji · Açık");
  await click("Cevabı Göster");
  await expect(page.locator(".face")).toContainText("yağmur");
  await click("İyi");
  await click("Turu bitir");
  await click("Profil");
  const download = page.waitForEvent("download");
  await click("İlerlemeyi Yedekle (JSON İndir)");
  const file = await (await download).path();
  await click("Açık temaya geç");
  await expect(page.locator(".light")).toHaveCount(1);
  page.on("dialog", (d) => d.accept());
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(page.locator(".light")).toHaveCount(0);
  await page.reload();
  await expect(page).toHaveURL(/profile$/);
  await expect(
    page.getByRole("progressbar", { name: "Bugünkü metro hedefi" }),
  ).toHaveAttribute("value", "1");

  await openDeckBrowser(page);
  // Redundant legacy N5 Kelimeler deck is removed; themed N5 decks hold all N5 cards.
  await expect(page.getByText("N5 Kelimeler", { exact: true })).toHaveCount(0);
  await page.getByText("N5 · Temel Fiiller", { exact: true }).click();
  // Front hides Furigana & Romaji by default until "İpucu Göster" is tapped.
  await expect(page.locator(".face small, .face p")).toHaveCount(0);
  await click("İpucu Göster");
  await expect(page.locator(".face")).toContainText("おきる");
  await expect(page.locator(".face")).not.toContainText("okiru");
  await click("Furigana · Açık");
  await expect(page.locator(".face")).toContainText("おきる");
});
