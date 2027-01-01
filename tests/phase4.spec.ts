import { expect, test, type Page } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import type { State } from "../src/db/storage";
import { openFreeToolsDrawer, openPracticeMode, switchLang } from "./helpers";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const silent = (page: Page) =>
  page.getByRole("button", { name: /^Sessiz Metro Modu/ });

type SpeechCall = { text: string; rate: number; voice: string };
type SpeechMock = {
  calls: SpeechCall[];
  cancelled: number;
  hold: boolean;
  japanese: boolean;
};
declare global {
  interface Window {
    speechMock: SpeechMock;
  }
}

async function mockSpeech(page: Page, japanese = true) {
  await page.addInitScript((japanese) => {
    const mock: SpeechMock = { calls: [], cancelled: 0, hold: false, japanese };
    window.speechMock = mock;
    class Utterance {
      voice?: SpeechSynthesisVoice;
      rate = 1;
      onend?: () => void;
      constructor(public text: string) {}
    }
    const voices = [
      {
        name: "Network English",
        lang: "en-US",
        localService: false,
        default: true,
      },
      {
        name: "Local British",
        lang: "en-GB",
        localService: true,
        default: false,
      },
      {
        name: "Local American",
        lang: "en-US",
        localService: true,
        default: false,
      },
      {
        name: "Network Japanese",
        lang: "ja-JP",
        localService: false,
        default: true,
      },
      {
        name: "Local Japanese",
        lang: "ja-JP",
        localService: true,
        default: false,
      },
    ];
    const engine = new EventTarget();
    let playing: Utterance | undefined;
    Object.assign(engine, {
      getVoices: () =>
        voices.filter(
          (voice) => mock.japanese || voice.name !== "Local Japanese",
        ),
      speak: (utterance: Utterance) => {
        mock.calls.push({
          text: utterance.text,
          rate: utterance.rate,
          voice: utterance.voice?.name ?? "",
        });
        playing = utterance;
        if (!mock.hold)
          setTimeout(() => {
            if (playing !== utterance) return;
            playing = undefined;
            utterance.onend?.();
          }, 0);
      },
      cancel: () => {
        playing = undefined;
        mock.cancelled++;
      },
    });
    Object.defineProperty(window, "speechSynthesis", { value: engine });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: Utterance,
    });
  }, japanese);
}

function speechCalls(page: Page) {
  return page.evaluate(() => window.speechMock.calls);
}

async function exportBackup(page: Page): Promise<State> {
  const pending = page.waitForEvent("download");
  await button(page, "İlerlemeyi Yedekle (JSON İndir)").click();
  return JSON.parse(readFileSync(await (await pending).path(), "utf8"));
}

async function importBackup(page: Page, value: unknown) {
  const imported = page.waitForEvent("dialog", {
    predicate: (dialog) => dialog.type() === "alert",
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(value)),
  });
  expect((await imported).message()).toBe("Yedek geri yüklendi.");
}

test("the 25-character writing pack ships in the offline manifest", () => {
  const pack = readdirSync("dist/assets").find((name) =>
    /^kanji_writing-.*\.json$/.test(name),
  );
  expect(pack).toBeDefined();
  expect(readFileSync("dist/sw.js", "utf8")).toContain("assets/" + pack);
  const kanji = JSON.parse(readFileSync("dist/assets/" + pack, "utf8"));
  expect(kanji).toHaveLength(25);
  expect(new Set(kanji.map((entry) => entry.character)).size).toBe(25);
  for (const { character, strokes, meaning, on, kun, example } of kanji) {
    expect(character).toMatch(/^\p{Script=Han}$/u);
    expect(strokes).toBeGreaterThan(0);
    for (const value of [
      meaning,
      on,
      kun,
      example.text,
      example.furigana,
      example.romaji,
      example.translation,
    ]) {
      expect(value.trim()).toBeTruthy();
    }
  }
});

test("finger strokes, undo, clear and character results persist after an offline reload", async ({
  page,
  context,
}) => {
  await page.goto("./writing");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await context.setOffline(true);
  const picker = page.getByRole("combobox", { name: "Çizilecek karakter" });
  await expect(picker.locator("option")).toHaveCount(46);
  await page.getByRole("button", { name: /Değiştir/ }).click();
  await button(page, "Katakana").click();
  await expect(picker.locator("option")).toHaveCount(46);
  await button(page, "Kanji").click();
  await expect(picker.locator("option")).toHaveCount(80);
  await expect(page.getByText("bir · 1 çizgi")).toBeVisible();
  await expect(page.locator(".drawing-meta rt")).toHaveText("ひとりぐらし");
  await button(page, "Furigana · Açık").click();
  await expect(page.locator(".drawing-meta rt")).toHaveCount(0);
  await button(page, "Romaji · Açık").click();
  await expect(page.getByText("hitorigurashi", { exact: true })).toHaveCount(0);
  await button(page, "Kılavuzu Gizle").click();
  await expect(page.locator(".drawing-guide")).toHaveCount(0);
  await button(page, "Kılavuzu Göster").click();
  await expect(page.locator(".drawing-guide")).toHaveText("一");

  const canvas = page.getByLabel("Japonca çizim alanı");
  const finger = await context.newCDPSession(page);
  async function draw(offset: number) {
    await canvas.scrollIntoViewIfNeeded();
    const bounds = (await canvas.boundingBox())!;
    const x = Math.round(bounds.x + 40),
      y = Math.round(bounds.y + offset);
    const before = await page.evaluate(() => scrollY);
    await finger.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    await finger.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + 45, y: y + 8 }],
    });
    await finger.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + 95, y: y + 20 }],
    });
    await finger.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    expect(await page.evaluate(() => scrollY)).toBe(before);
  }
  const pixels = (part: "top" | "bottom" | "all" = "all") =>
    canvas.evaluate((element: HTMLCanvasElement, part) => {
      const split = Math.floor(element.height * 0.35);
      const y = part === "bottom" ? split : 0;
      const height = part === "top" ? split : element.height - y;
      const data = element
        .getContext("2d")!
        .getImageData(0, y, element.width, height).data;
      let ink = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]) ink++;
      return ink;
    }, part);
  await draw(65);
  await expect.poll(() => pixels("top")).toBeGreaterThan(0);
  await expect.poll(() => pixels("bottom")).toBe(0);
  await draw(145);
  await expect.poll(() => pixels("bottom")).toBeGreaterThan(0);
  await button(page, "Geri Al").click();
  await expect.poll(() => pixels("bottom")).toBe(0);
  await expect.poll(() => pixels("top")).toBeGreaterThan(0);
  await button(page, "Temizle").click();
  await expect.poll(() => pixels()).toBe(0);
  await expect(button(page, "Oldu")).toBeDisabled();
  await draw(65);
  await button(page, "Tekrar Et").click();
  await expect(page.getByText("Tekrar gerekli · 1 deneme")).toBeVisible();
  await draw(65);
  await button(page, "Oldu").click();
  await expect(page.getByText("一 tamam. Sırada 二 var.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /Değiştir/ }).click();
  await button(page, "Kanji").click();
  await expect(page.getByText("Oldu · 2 deneme")).toBeVisible();
  await button(page, "Profil").click();
  await expect(
    page
      .getByRole("list", { name: "14 günlük etkinlik" })
      .getByRole("listitem"),
  ).toHaveCount(14);
  await expect(
    page.locator(".activity-grid [aria-current=date] strong"),
  ).toHaveText("2 etkinlik");
  await expect(
    page.locator(".dashboard").getByText("1 gün", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Çalışılan karakterler").locator(".."),
  ).toContainText("1");
  await expect(
    page.getByText("Oldu işaretli karakterler").locator(".."),
  ).toContainText("1");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Profil" })).toBeVisible();
});

test("Silent Metro Mode protects every speech entry point and voice status refreshes", async ({
  page,
}) => {
  await mockSpeech(page, false);
  await page.goto("./");
  await button(page, "Profil").click();
  await expect(page.getByText(/İngilizce · Local American/)).toBeVisible();
  await expect(page.getByText("Japonca · Bulunamadı")).toBeVisible();
  await expect(page.getByText(/Android’de Ayarlar/)).toBeVisible();
  await page.evaluate(() => {
    window.speechMock.japanese = true;
    speechSynthesis.dispatchEvent(new Event("voiceschanged"));
  });
  await expect(page.getByText(/Japonca · Local Japanese/)).toBeVisible();
  await button(page, "Oynatma hızı · Normal (1.0x)").click();
  await openFreeToolsDrawer(page);
  await button(page, "10 Kartlık Metro Turu").click();
  await page.evaluate(() => {
    window.speechMock.hold = true;
  });
  await button(page, "Kartı dinle").click();
  expect(await speechCalls(page)).toEqual([
    { text: "Good morning", rate: 0.75, voice: "Local American" },
  ]);
  await silent(page).click();
  await expect(button(page, "Kartı dinle")).toBeDisabled();
  expect(await page.evaluate(() => window.speechMock.cancelled)).toBe(1);
  await button(page, "Cevabı Göster").click();
  await expect(button(page, "Örneği Dinle")).toBeDisabled();
  await button(page, "Turu bitir").click();
  await button(page, "Profil").click();
  await expect(
    page.getByRole("button", { name: /otomatik oynat/ }),
  ).toHaveCount(0);
  await openPracticeMode(page, "Dil Bilgisi");
  await page.getByRole("button", { name: /To Be/ }).click();
  await expect(button(page, "Dinle").first()).toBeDisabled();
  await silent(page).click();
  await expect(button(page, "Dinle").first()).toBeEnabled();
  await button(page, "Dinle").first().click();
  await button(page, "Dil bilgisi derslerine dön").click();
  await openPracticeMode(page, "Okuma");
  await page.getByRole("button", { name: /Morning Subway/ }).click();
  await button(page, "1. cümleyi dinle").click();
  expect((await speechCalls(page)).at(-1)).toMatchObject({
    text: "Mia takes the subway every morning.",
    rate: 0.75,
  });
  await silent(page).click();
  await expect(button(page, "1. cümleyi dinle")).toBeDisabled();
  await page.reload();
  await expect(silent(page)).toHaveAttribute("aria-pressed", "true");
});

test("listening works in both languages offline and v1–v4 backups restore", async ({
  page,
  context,
}) => {
  await mockSpeech(page, false);
  await page.goto("./listening");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await context.setOffline(true);
  await page.reload();
  await silent(page).click();
  await expect(page.getByText(/Dinlemek için Sessiz Metro Modu/)).toBeVisible();
  await expect(button(page, "Dinlemeye Başla")).toBeDisabled();
  await silent(page).click();
  await button(page, "Dinlemeye Başla").click();
  expect(await speechCalls(page)).toHaveLength(0);

  const choices = page.locator(".grammar-choices button");
  async function finishDrill(voice: string, rate: number) {
    for (let index = 0; index < 5; index++) {
      await expect(choices).toHaveCount(4);
      if (rate === 0.75) {
        await expect(choices.first()).toBeDisabled();
        await button(page, "Yavaş Dinle (0.75x)").click();
        await button(page, "Tekrar Dinle").click();
        await button(page, "Yavaş Dinle (0.75x)").click();
      }
      await expect(choices.first()).toBeEnabled();
      expect((await speechCalls(page)).at(-1)).toMatchObject({ rate, voice });
      await choices.first().click();
      await expect(
        page.locator(".grammar-choices [data-mark=correct]"),
      ).toHaveCount(1);
      await button(page, index < 4 ? "Sonraki Soru" : "Sonucu Gör").click();
    }
    await expect(
      page.getByText("Dinleme alıştırması tamamlandı!"),
    ).toBeVisible();
  }
  await finishDrill("Local American", 0.75);
  await button(page, "Profil").click();
  await page.getByRole("button", { name: /otomatik oynat/ }).click();
  await switchLang(page, "jp");
  await openPracticeMode(page, "Dinleme");
  await expect(
    page.getByText(/Bu dil için çevrimdışı ses bulunamadı/),
  ).toBeVisible();
  await expect(button(page, "Dinlemeye Başla")).toBeDisabled();
  await page.evaluate(() => {
    window.speechMock.japanese = true;
    speechSynthesis.dispatchEvent(new Event("voiceschanged"));
  });
  await button(page, "Dinlemeye Başla").click();
  await finishDrill("Local Japanese", 1);
  await button(page, "Profil").click();
  for (const title of ["İngilizce A1–C1", "Japonca Kana–N1"]) {
    const section = page.getByRole("region", { name: title });
    await expect(
      section.getByText("Tamamlanan dinleme alıştırmaları").locator(".."),
    ).toHaveText("Tamamlanan dinleme alıştırmaları1");
  }
  await expect(
    page.locator(".activity-grid [aria-current=date] strong"),
  ).toHaveText("2 etkinlik");
  const backup = await exportBackup(page);
  expect(backup).toMatchObject({
    version: 6,
    audio: { autoplay: true },
    listening: {
      en: { completed: 1, answered: 5 },
      jp: { completed: 1, answered: 5 },
    },
  });

  const {
    audio,
    activity,
    listening,
    writing,
    reading,
    grammar,
    completed: _c,
    haptics: _h,
    sfx: _s,
    placement: _p,
    unlockedLevel: _u,
    ...legacy
  } = backup;
  const past = "2025-05-10";
  const v1 = {
    ...legacy,
    version: 1,
    light: true,
    history: { en: { [past]: 3 }, jp: {} },
  };
  const v2 = {
    ...v1,
    version: 2,
    grammar: {
      mistakes: {},
      lessons: { "en/to-be": { attempts: 4, correct: 3, completions: 1 } },
    },
  };
  const v3 = {
    ...v2,
    version: 3,
    reading: {
      ...reading,
      stories: { "en/subway": { completed: true, score: 2 } },
    },
  };
  page.on("dialog", (dialog) => dialog.accept());
  for (const previous of [v1, v2, v3]) {
    await importBackup(page, previous);
    const migrated = await exportBackup(page);
    expect(migrated).toMatchObject({
      version: 6,
      light: true,
      history: v1.history,
      activity: v1.history,
      writing: {},
      listening: { en: { completed: 0 }, jp: { completed: 0 } },
      grammar:
        previous.version >= 2 ? v2.grammar : { lessons: {}, mistakes: {} },
      reading: previous.version === 3 ? v3.reading : reading,
    });
  }
  const today = Object.keys(backup.activity.en)[0];
  const v4 = {
    ...backup,
    version: 4,
    lang: "en",
    grammar: v2.grammar,
    reading: v3.reading,
    progress: {
      "daily/Good morning": {
        interval: 15,
        reps: 3,
        due: Date.now(),
        ease: 2.5,
      },
    },
    history: { en: { [today]: 1 }, jp: {} },
    writing: { 一: { attempts: 2, mastered: true } },
  };
  await importBackup(page, v4);
  expect(await exportBackup(page)).toMatchObject({
    version: 6,
    lang: "en",
    grammar: v2.grammar,
    reading: v3.reading,
    progress: v4.progress,
    history: v4.history,
    writing: v4.writing,
  });
  await expect(
    page.getByRole("progressbar", { name: "Bugünkü metro hedefi" }),
  ).toHaveAttribute("value", "1");
  const en = page.getByRole("region", { name: "İngilizce A1–C1" });
  await expect(
    en.getByText("Pekiştirilen kartlar").locator(".."),
  ).toContainText("1 / 1500");
  await expect(
    en.getByText("Tamamlanan dil bilgisi dersleri").locator(".."),
  ).toContainText("1 /");
  await expect(
    en.getByText("Dil bilgisi doğruluğu").locator(".."),
  ).toContainText("%75");
  await expect(
    en.getByText("Tamamlanan hikâyeler").locator(".."),
  ).toContainText("1 / 29");
  await expect(
    page.getByText("Oldu işaretli karakterler").locator(".."),
  ).toContainText("1");
});
