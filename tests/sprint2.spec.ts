import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { conjugateVerb, jpVerbs } from "../src/engine/jpConjugate";
import { buildCloze } from "../src/modules/flashcards/Session";
import { btn, openPracticeMode, selectLevel, switchLang } from "./helpers";

async function expectZeroOverflow(page: Page) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(dims.scrollWidth).toBeLessThanOrEqual(dims.innerWidth);
}

async function mockSpeechAndMedia(page: Page) {
  await page.addInitScript(() => {
    const spoken: { text: string; rate: number }[] = [];
    const handlers: Record<string, (() => void) | null> = {};
    let audioCtxCreated = 0;
    let oscStarted = 0;

    (window as unknown as Record<string, unknown>).__testAudio = {
      spoken,
      handlers,
      getStats: () => ({ audioCtxCreated, oscStarted }),
    };

    const engine = Object.assign(new EventTarget(), {
      getVoices: () => [
        { name: "Local EN", lang: "en-US", localService: true, default: true },
        { name: "Local JP", lang: "ja-JP", localService: true, default: true },
      ],
      cancel() {},
      speak(u: SpeechSynthesisUtterance) {
        spoken.push({ text: u.text, rate: u.rate });
        setTimeout(() => u.onend?.(new Event("end") as SpeechSynthesisEvent), 25);
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        rate = 1;
        lang = "";
        voice?: SpeechSynthesisVoice;
        onend?: (e: Event) => void;
        onerror?: (e: Event) => void;
        constructor(public text: string) {}
      },
    });
    Object.defineProperty(window, "speechSynthesis", { value: engine });

    Object.defineProperty(navigator, "mediaSession", {
      configurable: true,
      value: {
        metadata: null,
        playbackState: "none",
        setActionHandler(action: string, handler: (() => void) | null) {
          handlers[action] = handler;
        },
      },
    });

    class MockAudioContext {
      state = "running";
      currentTime = 0;
      destination = {};
      constructor() {
        audioCtxCreated += 1;
      }
      resume() {
        return Promise.resolve();
      }
      createGain() {
        return {
          gain: {
            setValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
        };
      }
      createOscillator() {
        return {
          type: "sine",
          frequency: {
            setValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
          start() {
            oscStarted += 1;
          },
          stop() {},
        };
      }
    }
    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      value: MockAudioContext,
    });
  });
}

test("Japanese conjugation engine accurately conjugates Godan, Ichidan, and irregular verbs", () => {
  const byDict = (dict: string) => {
    const v = jpVerbs.find((item) => item.dict === dict);
    expect(v, `Missing verb: ${dict}`).toBeDefined();
    return v!;
  };

  // Godan - all 9 endings + exceptions
  expect(conjugateVerb(byDict("行く"), "masu").text).toBe("行きます");
  expect(conjugateVerb(byDict("行く"), "te").text).toBe("行って");
  expect(conjugateVerb(byDict("行く"), "ta").text).toBe("行った");
  expect(conjugateVerb(byDict("行く"), "nai").text).toBe("行かない");

  expect(conjugateVerb(byDict("会う"), "te").text).toBe("会って");
  expect(conjugateVerb(byDict("会う"), "nai").text).toBe("会わない");
  expect(conjugateVerb(byDict("待つ"), "te").text).toBe("待って");
  expect(conjugateVerb(byDict("作る"), "ta").text).toBe("作った");
  expect(conjugateVerb(byDict("飲む"), "te").text).toBe("飲んで");
  expect(conjugateVerb(byDict("遊ぶ"), "ta").text).toBe("遊んだ");
  expect(conjugateVerb(byDict("死ぬ"), "te").text).toBe("死んで");
  expect(conjugateVerb(byDict("書く"), "te").text).toBe("書いて");
  expect(conjugateVerb(byDict("泳ぐ"), "te").text).toBe("泳いで");
  expect(conjugateVerb(byDict("泳ぐ"), "ta").text).toBe("泳いだ");
  expect(conjugateVerb(byDict("話す"), "te").text).toBe("話して");
  expect(conjugateVerb(byDict("話す"), "masu").text).toBe("話します");

  // Tricky Godan verbs ending in -iru / -eru
  expect(conjugateVerb(byDict("入る"), "te").text).toBe("入って");
  expect(conjugateVerb(byDict("帰る"), "nai").text).toBe("帰らない");
  expect(conjugateVerb(byDict("走る"), "ta").text).toBe("走った");

  // Ichidan
  expect(conjugateVerb(byDict("食べる"), "masu").text).toBe("食べます");
  expect(conjugateVerb(byDict("食べる"), "te").text).toBe("食べて");
  expect(conjugateVerb(byDict("食べる"), "nai").text).toBe("食べない");
  expect(conjugateVerb(byDict("食べる"), "ta").text).toBe("食べた");
  expect(conjugateVerb(byDict("起きる"), "te").text).toBe("起きて");

  // Irregular する / compounds / 来る
  expect(conjugateVerb(byDict("する"), "masu").text).toBe("します");
  expect(conjugateVerb(byDict("する"), "te").text).toBe("して");
  expect(conjugateVerb(byDict("する"), "nai").text).toBe("しない");
  expect(conjugateVerb(byDict("する"), "ta").text).toBe("した");
  expect(conjugateVerb(byDict("勉強する"), "te").text).toBe("勉強して");
  expect(conjugateVerb(byDict("連絡する"), "nai").text).toBe("連絡しない");

  expect(conjugateVerb(byDict("来る"), "masu").furigana).toBe("きます");
  expect(conjugateVerb(byDict("来る"), "te").furigana).toBe("きて");
  expect(conjugateVerb(byDict("来る"), "nai").furigana).toBe("こない");
  expect(conjugateVerb(byDict("来る"), "ta").furigana).toBe("きた");

  // buildCloze case-insensitive & punctuation stripping
  expect(buildCloze("How are you?", "Hi, how are you today?")).toEqual({
    before: "Hi, ",
    match: "how are you",
    after: " today?",
  });
  expect(buildCloze("put off", "We will Put Off the trip.")).toEqual({
    before: "We will ",
    match: "Put Off",
    after: " the trip.",
  });
  expect(buildCloze("cat", "A category is big.")).toBeNull();
});

test("EN Cloze activates on reps >= 2 and Tekrar re-queues in-session without double-counting daily goal", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // Seed daily/Good morning with reps: 2 so it renders as an active Cloze flashcard
  await page.evaluate(async () => {
    const req = indexedDB.open("MetroLingo", 5);
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("learning", "readwrite");
        const store = tx.objectStore("learning");
        const get = store.get("state");
        get.onsuccess = () => {
          const state = get.result ?? {
            version: 5,
            completed: {},
            haptics: true,
            sfx: true,
            revision: 0,
            epoch: 0,
            lang: "en",
            light: false,
            romaji: true,
            furigana: true,
            progress: {},
            history: { en: {}, jp: {} },
            grammar: { lessons: {}, mistakes: {} },
            reading: { stories: {}, vocabulary: { en: {}, jp: {} } },
            audio: { silent: false, rate: 1, autoplay: false },
            activity: { en: {}, jp: {} },
            writing: {},
            listening: {
              en: { completed: 0, answered: 0, correct: 0 },
              jp: { completed: 0, answered: 0, correct: 0 },
            },
          };
          state.progress["daily/Good morning"] = {
            reps: 2,
            interval: 6,
            ease: 2.5,
            due: Date.now() - 10_000,
          };
          state.revision = (state.revision ?? 0) + 1;
          store.put(state, "state");
        };
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  });
  await page.reload();

  // Start A1 Unit 1 cards (10 cards)
  await page
    .locator(".unit")
    .first()
    .getByRole("button", { name: /Kelime · Günlük Hayat · 10 kart/ })
    .click();

  // Card 0 has reps: 2 -> Cloze front replaces target term with _____ and shows Turkish hint
  await expect(page.locator(".cloze-tag")).toHaveText("Boşluğu doldur");
  await expect(page.locator(".cloze-blank")).toHaveText("_____");
  await expect(page.locator(".cloze-hint")).toContainText("Günaydın");
  await expect(page.locator(".face")).not.toContainText("Good morning");

  // Back reveals the full highlighted sentence
  await btn(page, "Cevabı Göster").click();
  await expect(page.locator(".cloze-highlight")).toHaveText("Good morning");

  // Rate card 0 "Tekrar" -> queue grows from 10 to 11 (re-queued 3–4 cards later)
  await btn(page, "Tekrar").click();
  await expect(page.getByText("2 / 11")).toBeVisible();

  // Next 3 cards (indices 1, 2, 3) are normal cards; rate them "İyi"
  for (let i = 0; i < 3; i++) {
    await expect(page.locator(".requeue-badge")).toHaveCount(0);
    await btn(page, "Cevabı Göster").click();
    await btn(page, "İyi").click();
  }

  // Index 4 is the re-queued card 0 ("Good morning") with the reinforcement badge!
  await expect(page.locator(".requeue-badge")).toHaveText(
    "Tekrar · Pekiştirme",
  );
  await btn(page, "Cevabı Göster").click();
  await expect(page.locator(".face strong")).toHaveText("Good morning");
  await btn(page, "İyi").click();

  // Drain the remaining 6 cards (total 11 turns: 10 unique + 1 re-queued)
  for (let i = 0; i < 6; i++) {
    await btn(page, "Cevabı Göster").click();
    await btn(page, "İyi").click();
  }
  await expect(page.getByText(/10 kart çalıştın/)).toBeVisible();
  await btn(page, "Şimdilik bitir").click();

  // Daily goal MUST equal 10 (NOT 11 — no double-count!)
  await expect(page.locator(".goal b")).toHaveText("10");
});

test("Grammar Audio speaks fill prompts and post-answer solutions while respecting Silent Mode", async ({
  page,
}) => {
  await mockSpeechAndMedia(page);
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  await openPracticeMode(page, "Dil Bilgisi");
  await page.getByRole("button", { name: /To Be/ }).click();
  await btn(page, "Alıştırmaya Başla").click();

  // Prompt audio button on fill question
  await btn(page, "Soru cümlesini dinle").click();
  let spoken = await page.evaluate(
    () =>
      (window as unknown as { __testAudio: { spoken: { text: string }[] } })
        .__testAudio.spoken,
  );
  expect(spoken.at(-1)?.text).toContain("ready.");

  // Answer question -> post-answer ListenButton appears and speaks full correct sentence
  await btn(page, "am").click();
  await btn(page, "Doğru cümleyi dinle").click();
  spoken = await page.evaluate(
    () =>
      (window as unknown as { __testAudio: { spoken: { text: string }[] } })
        .__testAudio.spoken,
  );
  expect(spoken.at(-1)?.text).toBe("I am ready.");

  // Silent Metro Mode disables grammar audio button
  await page
    .locator(".grammar-session")
    .getByRole("button", { name: /^Sessiz Metro Modu/ })
    .click();
  await expect(btn(page, "Doğru cümleyi dinle")).toBeDisabled();
});

test("Mixed Unit Test combines vocab, grammar, reading, and silent-adapted listening", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // Enable Silent Metro Mode so listening item cleanly adapts to context matching
  await btn(page, "Sessiz Metro Modu").click();
  await page
    .locator(".unit")
    .first()
    .getByRole("button", { name: "Ünite Testi", exact: true })
    .click();

  const seenBadges = new Set<string>();
  const totalText = await page
    .locator(".grammar-session-bar span")
    .innerText();
  const total = Number(totalText.split("/")[1].trim());
  expect(total).toBeGreaterThanOrEqual(6);

  for (let i = 0; i < total; i++) {
    const badge = await page.locator(".unit-test-badge").innerText();
    seenBadges.add(badge);
    await page.locator(".grammar-choices button").first().click();
    await expect(page.locator(".grammar-feedback")).toBeVisible();
    await btn(page, i === total - 1 ? "Sonucu Gör" : "Devam Et").click();
  }

  expect(seenBadges.has("Kelime")).toBe(true);
  expect(seenBadges.has("Dil Bilgisi")).toBe(true);
  expect(seenBadges.has("Okuma")).toBe(true);
  expect(seenBadges.has("Bağlam · Sessiz Mod")).toBe(true);

  await expect(
    page.getByRole("heading", { name: "Ünite Testi tamamlandı!" }),
  ).toBeVisible();
  await expect(page.locator(".unit-test-breakdown")).toBeVisible();
  await btn(page, "Şimdilik bitir").click();
  await expect(page.locator(".unit").first()).toContainText("1/");
});

test("EN Contrastive Reflex and JP Conjugation/Particle Reflex work with Turkish tips", async ({
  page,
}) => {
  await mockSpeechAndMedia(page);
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // EN Contrastive Reflex
  await openPracticeMode(page, "Refleks");
  await expect(btn(page, "Aktif seviye (A1)")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await btn(page, "Refleks Turuna Başla (2 dk)").click();
  await expect(page.locator(".reflex-choices button")).toHaveCount(4);
  await expect(page.locator(".reflex-timer")).toBeVisible();
  await page.locator(".reflex-choices button").first().click();
  await expect(page.locator(".reflex-active .feedback-banner")).toBeVisible();
  await expect(page.locator(".reflex-active")).toHaveAttribute(
    "data-feedback",
    /^(correct|incorrect)$/,
  );

  // JP Conjugation & Particle Reflex
  await btn(page, "Bugün").click();
  await switchLang(page, "jp");
  await selectLevel(page, "N5");
  await openPracticeMode(page, "Refleks");
  await btn(page, "Fiil Çekimi").click();
  await btn(page, "Refleks Turuna Başla (2 dk)").click();
  await expect(page.locator(".unit-test-badge")).toContainText("Çekim");
  await expect(page.locator(".reflex-choices button")).toHaveCount(4);
  await page.locator(".reflex-choices button").first().click();
  await expect(page.locator(".reflex-active .feedback-banner")).toBeVisible();

  await openPracticeMode(page, "Kana");
  await openPracticeMode(page, "Refleks");
  await btn(page, "Edatlar (は/が/を/に/で)").click();
  await btn(page, "Refleks Turuna Başla (2 dk)").click();
  await expect(page.locator(".unit-test-badge")).toHaveText("Edat Refleksi");
  await page.locator(".reflex-choices button").first().click();
  await expect(page.locator(".reflex-active .feedback-banner")).toBeVisible();
});

test("Hands-Free Shadowing enforces Silent Mode guard, runs 0.75x -> pause -> 1.0x, and wires MediaSession", async ({
  page,
}) => {
  await mockSpeechAndMedia(page);
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // Enable Silent Metro Mode first
  await btn(page, "Sessiz Metro Modu").click();
  await openPracticeMode(page, "Gölgeleme");

  // Silent Mode guard with 1-tap turn-off button
  await expect(page.locator(".shadowing-silent-guard")).toBeVisible();
  await expect(btn(page, "Başlat")).toBeDisabled();
  await btn(page, "Sessiz Modu Kapat").click();
  await expect(page.locator(".shadowing-silent-guard")).toHaveCount(0);
  await expect(btn(page, "Başlat")).toBeEnabled();

  // Verify MediaSession handlers registered
  const registered = await page.evaluate(() =>
    Object.keys(
      (window as unknown as { __testAudio: { handlers: Record<string, unknown> } })
        .__testAudio.handlers,
    ),
  );
  expect(registered).toEqual(
    expect.arrayContaining(["play", "pause", "nexttrack", "previoustrack"]),
  );

  // Start shadowing -> 0.75x slow -> 2.5s visual countdown pause -> 1.0x normal
  await btn(page, "Başlat").click();
  await expect(page.locator(".shadowing-phase")).toContainText(
    "Şimdi sen tekrarla",
  );
  await expect(page.locator(".shadowing-countdown")).toBeVisible();
  // Wait for 2.5s pause to finish and 1.0x normal playback to trigger
  await expect(page.locator(".shadowing-phase")).toContainText("Normal (1.0×)", {
    timeout: 5000,
  });

  const rates = await page.evaluate(() =>
    (
      window as unknown as {
        __testAudio: { spoken: { text: string; rate: number }[] };
      }
    ).__testAudio.spoken.map((s) => s.rate),
  );
  expect(rates.slice(0, 2)).toEqual([0.75, 1]);

  // Earbud nexttrack action advances sentence
  const beforeText = await page.locator(".shadowing-sentence").innerText();
  await page.evaluate(() =>
    (
      window as unknown as {
        __testAudio: { handlers: Record<string, () => void> };
      }
    ).__testAudio.handlers.nexttrack(),
  );
  await expect(page.locator(".shadowing-sentence")).not.toHaveText(beforeText);
  await btn(page, "Duraklat").click();
});

test("Web Audio SFX respects Settings toggle, JSON backup (incl. legacy v5), and Silent Metro Mode", async ({
  page,
}) => {
  await mockSpeechAndMedia(page);
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

  // Verify default SFX is ON and fires on answer
  await openPracticeMode(page, "Dil Bilgisi");
  await page.getByRole("button", { name: /To Be/ }).click();
  await btn(page, "Alıştırmaya Başla").click();
  await btn(page, "am").click();
  let stats = await page.evaluate(() =>
    (
      window as unknown as {
        __testAudio: { getStats: () => { audioCtxCreated: number; oscStarted: number } };
      }
    ).__testAudio.getStats(),
  );
  expect(stats.oscStarted).toBeGreaterThan(0);

  // Enable Silent Metro Mode -> strictly ZERO new SFX oscillators fire
  const beforeSilent = stats.oscStarted;
  await page
    .locator(".grammar-session")
    .getByRole("button", { name: /^Sessiz Metro Modu/ })
    .click();
  await btn(page, "Devam Et").click();
  await btn(page, "are").click();
  stats = await page.evaluate(() =>
    (
      window as unknown as {
        __testAudio: { getStats: () => { audioCtxCreated: number; oscStarted: number } };
      }
    ).__testAudio.getStats(),
  );
  expect(stats.oscStarted).toBe(beforeSilent);

  // Go to Settings, disable SFX, verify persistence and JSON backup roundtrip
  await btn(page, "Dil bilgisi derslerine dön").click();
  await btn(page, "Ayarlar").click();
  const sfxBtn = page.getByRole("button", { name: /^Ses Efektleri/ });
  await expect(sfxBtn).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByText(/Sessiz Metro Modu açıkken ses efektleri otomatik/),
  ).toBeVisible();
  await sfxBtn.click();
  await expect(sfxBtn).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(sfxBtn).toHaveAttribute("aria-pressed", "false");

  const download = page.waitForEvent("download");
  await btn(page, "İlerlemeyi Yedekle (JSON İndir)").click();
  const backup = JSON.parse(readFileSync(await (await download).path(), "utf8"));
  expect(backup.sfx).toBe(false);

  // Legacy v5 backup omitting `sfx` restores cleanly and defaults to true
  const { sfx: _omit, ...legacyV5 } = backup;
  page.on("dialog", (d) => void d.accept());
  const restored = page.waitForEvent("dialog", {
    predicate: (d) => d.type() === "alert",
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "legacy-v5-no-sfx.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(legacyV5)),
  });
  expect((await restored).message()).toBe("Yedek geri yüklendi.");
  await expect(sfxBtn).toHaveAttribute("aria-pressed", "true");
});

for (const [width, height] of [
  [360, 740],
  [390, 844],
]) {
  test(`Sprint 2 views have 0px horizontal overflow at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("./");
    await page.getByText("Çevrimdışı kullanıma hazır").waitFor();

    await openPracticeMode(page, "Refleks");
    await expectZeroOverflow(page);
    await btn(page, "Refleks Turuna Başla (2 dk)").click();
    await expectZeroOverflow(page);
    await page.locator(".reflex-choices button").first().click();
    await expectZeroOverflow(page);

    await openPracticeMode(page, "Gölgeleme");
    await expectZeroOverflow(page);

    await switchLang(page, "jp");
    await openPracticeMode(page, "Refleks");
    await expectZeroOverflow(page);
    await openPracticeMode(page, "Gölgeleme");
    await expectZeroOverflow(page);

    await btn(page, "Bugün").click();
    await switchLang(page, "en");
    await page
      .locator(".unit")
      .first()
      .getByRole("button", { name: "Ünite Testi", exact: true })
      .click();
    await expectZeroOverflow(page);
    await page.locator(".grammar-choices button").first().click();
    await expectZeroOverflow(page);

    await btn(page, "Yola dön").click();
    await btn(page, "Ayarlar").click();
    await expectZeroOverflow(page);
  });
}
