import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { conjugateVerb, jpVerbs } from "../src/engine/jpConjugate";
import { buildCloze } from "../src/modules/flashcards/Session";
import {
  btn,
  openFreeToolsDrawer,
  openPracticeMode,
  pickPlacementOption,
  selectLevel,
  switchLang,
} from "./helpers";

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
        setTimeout(
          () => u.onend?.(new Event("end") as SpeechSynthesisEvent),
          25,
        );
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

  expect(conjugateVerb(byDict("入る"), "te").text).toBe("入って");
  expect(conjugateVerb(byDict("帰る"), "nai").text).toBe("帰らない");
  expect(conjugateVerb(byDict("走る"), "ta").text).toBe("走った");

  expect(conjugateVerb(byDict("食べる"), "masu").text).toBe("食べます");
  expect(conjugateVerb(byDict("食べる"), "te").text).toBe("食べて");
  expect(conjugateVerb(byDict("食べる"), "nai").text).toBe("食べない");
  expect(conjugateVerb(byDict("食べる"), "ta").text).toBe("食べた");
  expect(conjugateVerb(byDict("起きる"), "te").text).toBe("起きて");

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
  await pickPlacementOption(page, "A1");

  // Seed daily/Good morning with reps: 2 so it renders as an active Cloze flashcard
  await page.evaluate(async () => {
    const req = indexedDB.open("MetroLingo", 6);
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("learning", "readwrite");
        const store = tx.objectStore("learning");
        const get = store.get("state");
        get.onsuccess = () => {
          const state = get.result;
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

  // Launch 10-card review tour (Good morning is due so it leads card 0!)
  await openFreeToolsDrawer(page);
  await btn(page, "10 Kartlık Metro Turu").click();

  await expect(page.locator(".cloze-tag")).toHaveText("Boşluğu doldur");
  await expect(page.locator(".cloze-blank")).toHaveText("_____");
  await expect(page.locator(".cloze-hint")).toContainText("Günaydın");
  await expect(page.locator(".face")).not.toContainText("Good morning");

  await btn(page, "Cevabı Göster").click();
  await expect(page.locator(".cloze-highlight")).toHaveText("Good morning");

  // Rate card 0 "Tekrar" -> queue grows from 10 to 11
  await btn(page, "Tekrar").click();
  await expect(page.getByText("2 / 11")).toBeVisible();

  for (let i = 0; i < 3; i++) {
    await expect(page.locator(".requeue-badge")).toHaveCount(0);
    await btn(page, "Cevabı Göster").click();
    await btn(page, "İyi").click();
  }

  // Index 4 is the re-queued card 0 ("Good morning") with reinforcement badge!
  await expect(page.locator(".requeue-badge")).toHaveText(
    "Tekrar · Pekiştirme",
  );
  await btn(page, "Cevabı Göster").click();
  await expect(page.locator(".face strong")).toHaveText("Good morning");
  await btn(page, "İyi").click();

  for (let i = 0; i < 6; i++) {
    await btn(page, "Cevabı Göster").click();
    await btn(page, "İyi").click();
  }
  await expect(page.getByText(/10 kart çalıştın/)).toBeVisible();
  await btn(page, "Yola Dön").click();

  // Daily goal MUST equal 10 (NOT 11 — no double-count!)
  await btn(page, "Profil").click();
  await expect(
    page.getByRole("progressbar", { name: "Bugünkü metro hedefi" }),
  ).toHaveAttribute("value", "10");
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

  await btn(page, "Soru cümlesini dinle").click();
  let spoken = await page.evaluate(
    () =>
      (window as unknown as { __testAudio: { spoken: { text: string }[] } })
        .__testAudio.spoken,
  );
  expect(spoken.at(-1)?.text).toContain("ready.");

  await btn(page, "am").click();
  await btn(page, "Doğru cümleyi dinle").click();
  spoken = await page.evaluate(
    () =>
      (window as unknown as { __testAudio: { spoken: { text: string }[] } })
        .__testAudio.spoken,
  );
  expect(spoken.at(-1)?.text).toBe("I am ready.");

  await page
    .locator(".grammar-session")
    .getByRole("button", { name: /^Sessiz Metro Modu/ })
    .click();
  await expect(btn(page, "Doğru cümleyi dinle")).toBeDisabled();
});

test("Mixed Unit Exam combines vocab, grammar, reading, and silent-adapted listening", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");

  // Complete all prior steps in A1 Unit 0 so Ünite Sınavı is the active unlocked node
  await page.evaluate(async () => {
    const req = indexedDB.open("MetroLingo", 6);
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("learning", "readwrite");
        const store = tx.objectStore("learning");
        const get = store.get("state");
        get.onsuccess = () => {
          const state = get.result;
          state.completed = {
            ...state.completed,
            "en/A1/0/cards": true,
            "en/A1/0/cards-2": true,
            "en/A1/0/cards-3": true,
            "en/A1/0/cards-expansion-1": true,
            "en/A1/0/cards-expansion-2": true,
            "en/A1/0/en/to-be": true,
            "en/A1/0/en/present-simple": true,
            "en/A1/0/reflex": true,
            "en/A1/0/en/subway": true,
            "en/A1/0/en/coffee": true,
            "en/A1/0/listen": true,
            "en/A1/0/roleplay": true,
          };
          state.revision += 1;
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

  // Build exact answer lookups from EN data packs so the exam passes honestly (>= 80%)
  const dailyCards = ["daily", "a1_expansion"].flatMap((deck) =>
    JSON.parse(readFileSync(`src/data/en/${deck}.json`, "utf8")),
  ) as {
    front: string;
    meaning: string;
  }[];
  const enGrammar = JSON.parse(readFileSync("src/data/en/grammar.json", "utf8")) as {
    exercises: {
      type: string;
      sentence?: { text: string };
      options?: { text: string }[];
      answer?: number;
    }[];
  }[];
  const enStories = JSON.parse(readFileSync("src/data/en/stories.json", "utf8")) as {
    sentences: { translationTr: string; tokens: { surface: string }[]; ending: string }[];
    questions: { promptTr: string; optionsTr: string[]; answer: number }[];
  }[];

  const cardMeaning = new Map(dailyCards.map((c) => [c.front, c.meaning]));
  const grammarAns = new Map<string, string>();
  for (const lesson of enGrammar) {
    for (const ex of lesson.exercises) {
      if (ex.type === "fill" && ex.sentence && ex.options && ex.answer !== undefined) {
        grammarAns.set(ex.sentence.text, ex.options[ex.answer].text);
      }
    }
  }
  const readingAns = new Map<string, string>();
  const sentenceTr = new Map<string, string>();
  for (const story of enStories) {
    for (const q of story.questions) {
      readingAns.set(q.promptTr, q.optionsTr[q.answer]);
    }
    for (const s of story.sentences) {
      const text = s.tokens.map((t) => t.surface).join(" ") + s.ending;
      sentenceTr.set(text.replace(/\s+/g, " ").trim(), s.translationTr);
    }
  }

  // Enable Silent Metro Mode so listening item cleanly adapts to context matching
  await btn(page, "Sessiz Metro Modu").click();
  await page.locator('[data-node-status="active"]').click();

  const seenBadges = new Set<string>();
  const totalText = await page
    .locator(".grammar-session-bar span")
    .innerText();
  const total = Number(totalText.split("/")[1].trim());
  expect(total).toBeGreaterThanOrEqual(6);

  for (let i = 0; i < total; i++) {
    const badge = await page.locator(".unit-test-badge").innerText();
    seenBadges.add(badge);
    const choices = page.locator(".grammar-choices button");
    let expected: string | undefined;
    if (badge === "Kelime") {
      const word = (await page.locator(".unit-test-prompt strong").innerText()).trim();
      expected = cardMeaning.get(word);
    } else if (badge === "Dil Bilgisi") {
      const sent = (
        await page.locator(".grammar-question > .grammar-reading span").first().innerText()
      ).trim();
      expected = grammarAns.get(sent);
    } else if (badge === "Okuma") {
      const prompt = (await page.locator(".grammar-question > p").first().innerText()).trim();
      expected = readingAns.get(prompt);
    } else {
      const txt = (
        await page.locator(".unit-test-prompt .grammar-reading span").first().innerText()
      )
        .replace(/\s+/g, " ")
        .trim();
      expected = cardMeaning.get(txt) ?? sentenceTr.get(txt);
    }
    if (expected) {
      const match = choices.filter({ hasText: expected });
      if ((await match.count()) > 0) await match.first().click();
      else await choices.first().click();
    } else {
      await choices.first().click();
    }
    await expect(page.locator(".grammar-feedback")).toBeVisible();
    await btn(page, i === total - 1 ? "Sonucu Gör" : "Devam Et").click();
  }

  expect(seenBadges.has("Kelime")).toBe(true);
  expect(seenBadges.has("Dil Bilgisi")).toBe(true);
  expect(seenBadges.has("Okuma")).toBe(true);
  expect(seenBadges.has("Bağlam · Sessiz Mod")).toBe(true);

  await expect(
    page.getByRole("heading", { name: "Ünite Sınavı tamamlandı!" }),
  ).toBeVisible();
  await expect(page.locator(".unit-test-breakdown")).toBeVisible();
  await btn(page, "Yola Dön").click();
  // Unit 1 is now 100% completed, unlocking Unit 2 Step 1!
  await expect(page.locator("#unit-1 .path-node").first()).toHaveAttribute(
    "data-node-status",
    "active",
  );
});

test("EN Contrastive Reflex and JP Conjugation/Particle Reflex work with Turkish tips", async ({
  page,
}) => {
  await mockSpeechAndMedia(page);
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");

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
  await btn(page, "Yol").click();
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

  await btn(page, "Sessiz Metro Modu").click();
  await openPracticeMode(page, "Gölgeleme");

  await expect(page.locator(".shadowing-silent-guard")).toBeVisible();
  await expect(btn(page, "Başlat")).toBeDisabled();
  await btn(page, "Sessiz Modu Kapat").click();
  await expect(page.locator(".shadowing-silent-guard")).toHaveCount(0);
  await expect(btn(page, "Başlat")).toBeEnabled();

  const registered = await page.evaluate(() =>
    Object.keys(
      (
        window as unknown as {
          __testAudio: { handlers: Record<string, unknown> };
        }
      ).__testAudio.handlers,
    ),
  );
  expect(registered).toEqual(
    expect.arrayContaining(["play", "pause", "nexttrack", "previoustrack"]),
  );

  await btn(page, "Başlat").click();
  await expect(page.locator(".shadowing-phase")).toContainText(
    "Şimdi sen tekrarla",
  );
  await expect(page.locator(".shadowing-countdown")).toBeVisible();
  await expect(page.locator(".shadowing-phase")).toContainText(
    "Normal (1.0×)",
    { timeout: 5000 },
  );

  const rates = await page.evaluate(() =>
    (
      window as unknown as {
        __testAudio: { spoken: { text: string; rate: number }[] };
      }
    ).__testAudio.spoken.map((s) => s.rate),
  );
  expect(rates.slice(0, 2)).toEqual([0.75, 1]);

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

  await openPracticeMode(page, "Dil Bilgisi");
  await page.getByRole("button", { name: /To Be/ }).click();
  await btn(page, "Alıştırmaya Başla").click();
  await btn(page, "am").click();
  let stats = await page.evaluate(() =>
    (
      window as unknown as {
        __testAudio: {
          getStats: () => { audioCtxCreated: number; oscStarted: number };
        };
      }
    ).__testAudio.getStats(),
  );
  expect(stats.oscStarted).toBeGreaterThan(0);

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
        __testAudio: {
          getStats: () => { audioCtxCreated: number; oscStarted: number };
        };
      }
    ).__testAudio.getStats(),
  );
  expect(stats.oscStarted).toBe(beforeSilent);

  await btn(page, "Dil bilgisi derslerine dön").click();
  await btn(page, "Profil").click();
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
  const {
    sfx: _omit,
    placement: _p,
    unlockedLevel: _u,
    ...legacyBase
  } = backup;
  const legacyV5 = { ...legacyBase, version: 5 };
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
    await pickPlacementOption(page, "A1");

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

    await btn(page, "Profil").click();
    await expectZeroOverflow(page);
  });
}
