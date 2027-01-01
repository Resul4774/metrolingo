import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Card, WritingCharacter } from "../src/data";
import { formatCardHint } from "../src/modules/flashcards/Session";
import type { RoleplayScenario } from "../src/modules/roleplay/model";
import {
  btn,
  openDeckBrowser,
  openFreeToolsDrawer,
  openPracticeMode,
  pickPlacementOption,
  selectLevel,
  switchLang,
} from "./helpers";

const loadJson = <T>(rel: string): T =>
  JSON.parse(readFileSync(rel, "utf8")) as T;

async function expectZeroOverflow(page: Page) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(dims.scrollWidth).toBeLessThanOrEqual(dims.innerWidth);
}

async function mockVoiceMirrorAPIs(
  page: Page,
  mode: "ok" | "denied" | "unsupported" = "ok",
) {
  await page.addInitScript((mockMode) => {
    const events: string[] = [];
    const revokedUrls: string[] = [];
    let createdCount = 0;
    let trackStops = 0;

    (window as unknown as Record<string, unknown>).__vm = {
      events,
      revokedUrls,
      getStats: () => ({ createdCount, trackStops }),
      clearEvents: () => {
        events.length = 0;
      },
    };

    // Mock speechSynthesis
    const engine = Object.assign(new EventTarget(), {
      getVoices: () => [
        { name: "Local EN", lang: "en-US", localService: true, default: true },
        { name: "Local JP", lang: "ja-JP", localService: true, default: true },
      ],
      cancel() {},
      speak(u: SpeechSynthesisUtterance) {
        events.push(`tts:${u.rate}:${u.text}`);
        setTimeout(
          () => u.onend?.(new Event("end") as SpeechSynthesisEvent),
          20,
        );
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: class {
        rate = 1;
        lang = "";
        voice?: SpeechSynthesisVoice;
        onend?: (e: Event) => void;
        onerror?: (e: Event) => void;
        constructor(public text: string) {}
      },
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: engine,
    });

    // Mock URL createObjectURL / revokeObjectURL
    const origCreate = URL.createObjectURL.bind(URL);
    const origRevoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      if (obj instanceof Blob && obj.type.startsWith("audio/")) {
        createdCount += 1;
        const url = `blob:mock-audio-${createdCount}`;
        events.push(`blob:create:${url}`);
        return url;
      }
      return origCreate(obj);
    };
    URL.revokeObjectURL = (url: string) => {
      if (url.startsWith("blob:mock-audio-")) {
        revokedUrls.push(url);
        events.push(`blob:revoke:${url}`);
        return;
      }
      origRevoke(url);
    };

    // Mock Audio playback
    Object.defineProperty(window, "Audio", {
      configurable: true,
      value: class MockAudio {
        onended: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(public src: string) {}
        play() {
          events.push(`audio:play:${this.src}`);
          setTimeout(() => this.onended?.(), 25);
          return Promise.resolve();
        }
        pause() {
          events.push(`audio:pause:${this.src}`);
        }
      },
    });

    if (mockMode === "unsupported") {
      Object.defineProperty(window, "MediaRecorder", {
        configurable: true,
        value: undefined,
      });
      return;
    }

    // Mock getUserMedia
    const mediaDevices = {
      getUserMedia: () => {
        if (mockMode === "denied") {
          const err = new Error("Permission denied");
          err.name = "NotAllowedError";
          return Promise.reject(err);
        }
        return Promise.resolve({
          getTracks: () => [
            {
              stop() {
                trackStops += 1;
                events.push("track:stop");
              },
            },
          ],
        });
      },
    };
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: mediaDevices,
    });

    // Mock MediaRecorder
    class MockMediaRecorder {
      state: "inactive" | "recording" = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      static isTypeSupported(t: string) {
        return t.startsWith("audio/webm");
      }
      constructor(public stream: MediaStream) {}
      start() {
        this.state = "recording";
        events.push("rec:start");
      }
      stop() {
        if (this.state === "inactive") return;
        this.state = "inactive";
        events.push("rec:stop");
        const blob = new Blob([new Uint8Array([1, 2, 3, 4])], {
          type: this.mimeType,
        });
        setTimeout(() => {
          this.ondataavailable?.({ data: blob });
          this.onstop?.();
        }, 10);
      }
    }
    Object.defineProperty(window, "MediaRecorder", {
      configurable: true,
      value: MockMediaRecorder,
    });
  }, mode);
}

async function seedCompleted(page: Page, keys: string[]) {
  await page.evaluate(async (completedKeys) => {
    const req = indexedDB.open("MetroLingo", 6);
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("learning", "readwrite");
        const store = tx.objectStore("learning");
        const get = store.get("state");
        get.onsuccess = () => {
          const state = get.result;
          for (const k of completedKeys) state.completed[k] = true;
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
  }, keys);
}

const masteryScenarios = [
  ...loadJson<RoleplayScenario[]>("src/data/en/roleplays.json")
    .filter(({ level }) => ["B1", "B2", "C1"].includes(level)),
  ...loadJson<RoleplayScenario[]>("src/data/jp/roleplays.json")
    .filter(({ level }) => level !== "N5"),
];
for (const [i, scenario] of masteryScenarios.entries()) {
  test(`offline ${scenario.id} opens from Yol, branches, and unlocks the exam`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize(i % 2 === 0
      ? { width: 360, height: 740 }
      : { width: 390, height: 844 });
    await page.goto("./");
    await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
    await expect.poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    ).toBe(true);
    await context.setOffline(true);
    await page.reload();
    if (scenario.lang === "jp") await switchLang(page, "jp");
    await pickPlacementOption(page, scenario.level);

    const roleplay = page.locator(
      `#unit-${scenario.unitIndex} [data-node-kind="roleplay"]`,
    );
    await expect(roleplay).toContainText(scenario.titleTr);
    const allNodes = page.locator(".path-node");
    const ids = await allNodes.evaluateAll((nodes) =>
      nodes.map(({ id }) => id.replace(/^node-/, "")),
    );
    const step = `${scenario.lang}/${scenario.level}/${scenario.unitIndex}/roleplay`;
    const index = ids.indexOf(step);
    expect(index).toBeGreaterThan(0);
    expect(ids[index + 1]).toBe(step.replace(/roleplay$/, "test"));
    await seedCompleted(page, ids.slice(0, index));
    await page.reload();
    await expect(roleplay).toHaveAttribute("data-node-status", "active");
    await expectZeroOverflow(page);

    await roleplay.click();
    const scene = page.locator(".roleplay-session");
    const coach = scene.locator(".roleplay-coach");
    const npc = scene.locator('.roleplay-bubble[data-sender="npc"]');
    if (scenario.lang === "jp") {
      await expect(scene.locator(".roleplay-politeness")).toContainText("敬語");
      await expect(npc.first().locator(".roleplay-furigana")).not.toBeEmpty();
      await expect(npc.first().locator(".roleplay-romaji")).not.toBeEmpty();
    }
    for (const [turnIndex, turn] of scenario.turns.entries()) {
      await expect(npc.last()).toContainText(turn.npcLine.text);
      await expect(scene.locator(".roleplay-choice")).toHaveCount(3);
      const natural = turn.choices.find(({ tone }) => tone === "natural")!;
      const choices = turnIndex === 0
        ? [...turn.choices.filter(({ tone }) => tone !== "natural"), natural]
        : [natural];
      for (const choice of choices) {
        await scene.locator(".roleplay-choice").filter({
          has: page.getByText(choice.text, { exact: true }),
        }).click();
        await expect(npc.last()).toContainText(choice.npcReaction.text);
        await expect(coach).toContainText(choice.coachTr);
        await expectZeroOverflow(page);
      }
      await scene.locator(".dock .primary").click();
    }
    await expect(page.getByRole("heading", { name: "Diyalog tamamlandı!" })).toBeVisible();
    await expect(page.getByText("Kilidi açılan adım: Ünite Sınavı")).toBeVisible();
    await btn(page, "Yola Dön").click();
    await expect(page.locator(`#unit-${scenario.unitIndex} [data-node-kind="exam"]`))
      .toHaveAttribute("data-node-status", "active");
    await openPracticeMode(page, "Rol Yapma");
    const hub = page.locator(".roleplay-hub");
    await expect(hub.locator(".roleplay-hub-card")).toHaveCount(scenario.lang === "jp" ? 14 : 11);
    const replay = hub.locator(".roleplay-hub-card").filter({ hasText: scenario.titleTr });
    await replay.getByRole("button", { name: "Tekrar Oyna" }).click();
    await expect(scene).toContainText(scenario.titleTr);
    await expectZeroOverflow(page);
  });
}

for (const [i, level] of ["A1", "A2"].entries()) {
  test(`first ${level} expansion lesson loads on demand and works offline`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize(i === 0
      ? { width: 360, height: 740 }
      : { width: 390, height: 844 });
    const pack = `${level.toLowerCase()}_expansion`;
    const firstCard = loadJson<Card[]>(`src/data/en/${pack}.json`)[0];
    const requests = new Set<string>();
    page.on("request", (request) => {
      const name = new URL(request.url()).pathname.split("/").at(-1)!;
      if (/^a[12]_expansion-.*\.json$/.test(name) && request.resourceType() === "fetch")
        requests.add(name.split("-")[0]);
    });
    await page.goto("./");
    await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
    await expect.poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    ).toBe(true);
    expect([...requests]).toEqual([]);
    await context.setOffline(true);
    await page.reload();
    await pickPlacementOption(page, level);
    const step = `en/${level}/0/cards-expansion-1`;
    const node = page.locator(`[id="node-${step}"]`);
    await expect(node).toBeVisible();
    expect([...requests]).toEqual([pack]);
    await seedCompleted(page, await page.locator(".path-node").evaluateAll(
      (nodes, stop) => nodes.map(({ id }) => id.slice(5)).slice(
        0, nodes.findIndex(({ id }) => id === "node-" + stop),
      ),
      step,
    ));
    await page.reload();
    await expect(node).toHaveAttribute("data-node-status", "active");
    await node.click();
    await expect(page.locator(".teach-word")).toHaveText(firstCard.front);
    await expect(page.locator(".teach-example-tr")).toHaveText(firstCard.translation);
    await expectZeroOverflow(page);
  });
}

test("Roleplay nodes sit right before Ünite Sınavı, enforce >=70% threshold, coach tone, and unlock replay hub", async ({
  page,
}) => {
  await mockVoiceMirrorAPIs(page, "ok");
  const enScenarios = loadJson<RoleplayScenario[]>("src/data/en/roleplays.json");
  const jpScenarios = loadJson<RoleplayScenario[]>("src/data/jp/roleplays.json");
  const subway = enScenarios.find((s) => s.id === "en/a1-subway-card")!;

  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");

  // Confirm EN A1 Unit 0 places Roleplay node right before Ünite Sınavı
  const enUnit0 = page.locator("#unit-0");
  await expect(enUnit0.locator('[data-node-kind="roleplay"]')).toBeVisible();
  const enUnit0Labels = await enUnit0.locator(".path-node").allInnerTexts();
  const rpIdx = enUnit0Labels.findIndex((t) => /Rol · Metro Kartı/.test(t));
  const examIdx = enUnit0Labels.findIndex((t) => /Ünite Sınavı/.test(t));
  expect(rpIdx).toBeGreaterThan(-1);
  expect(examIdx).toBe(rpIdx + 1);

  // Unlock up to listen so Roleplay node is active
  await seedCompleted(page, [
    "en/A1/0/cards",
    "en/A1/0/cards-2",
    "en/A1/0/cards-3",
    "en/A1/0/cards-expansion-1",
    "en/A1/0/cards-expansion-2",
    "en/A1/0/en/to-be",
    "en/A1/0/en/present-simple",
    "en/A1/0/reflex",
    "en/A1/0/en/subway",
    "en/A1/0/en/coffee",
    "en/A1/0/listen",
  ]);
  await page.reload();
  await expect(page.locator('[data-node-status="active"]')).toContainText(
    "Metro Kartı",
  );

  // 1. Fail attempt (< 70% first-try natural: pick wrong/awkward on turns 1 & 2 first = 3/5 = 60%)
  await page.locator('[data-node-status="active"]').click();
  await expect(page.locator(".roleplay-session")).toBeVisible();

  // Check per-bubble Turkish translation toggle on initial NPC bubble
  const firstBubble = page.locator(".roleplay-bubble").first();
  await expect(firstBubble.locator(".roleplay-translation")).toHaveCount(0);
  await firstBubble.getByRole("button", { name: "Çeviri" }).click();
  await expect(firstBubble.locator(".roleplay-translation")).toContainText(
    subway.turns[0].npcLine.translationTr,
  );

  for (let i = 0; i < subway.turns.length; i++) {
    const turn = subway.turns[i];
    const wrong = turn.choices.find((c) => c.tone === "wrong")!;
    const awkward = turn.choices.find((c) => c.tone === "awkward")!;
    const natural = turn.choices.find((c) => c.tone === "natural")!;

    if (i === 0) {
      // Wrong choice -> red banner + NPC reaction + no dead-end
      const wrongBtn = page
        .locator(".roleplay-choice")
        .filter({ hasText: wrong.text });
      await wrongBtn.click();
      await expect(wrongBtn).toHaveAttribute("data-mark", "incorrect");
      await expect(page.locator(".roleplay-coach")).toHaveAttribute(
        "data-mark",
        "incorrect",
      );
      await expect(page.locator(".roleplay-coach")).toContainText(wrong.coachTr);

      // Awkward choice -> amber retry banner + coaching
      const awkwardBtn = page
        .locator(".roleplay-choice")
        .filter({ hasText: awkward.text });
      await awkwardBtn.click();
      await expect(awkwardBtn).toHaveAttribute("data-mark", "retry");
      await expect(page.locator(".roleplay-coach")).toHaveAttribute(
        "data-mark",
        "retry",
      );
    } else if (i === 1) {
      await page
        .locator(".roleplay-choice")
        .filter({ hasText: awkward.text })
        .click();
    }

    await page
      .locator(".roleplay-choice")
      .filter({ hasText: natural.text })
      .click();
    await expect(page.locator(".roleplay-coach")).toHaveAttribute(
      "data-mark",
      "correct",
    );
    // Natural reply exposes VoiceMirror toggle when Silent Mode is OFF
    await expect(
      page.locator(".roleplay-coach").getByRole("button", { name: "Sesli Söyle" }),
    ).toBeVisible();

    await page.locator(".dock .primary").click();
  }

  // Must NOT unlock or show confetti at 60% (< 70%)
  await expect(
    page.getByRole("heading", { name: "Neredeyse oldu! Bir tur daha prova yapalım" }),
  ).toBeVisible();
  await expect(page.locator(".celebration")).toHaveCount(0);
  await expect(btn(page, "Sıradaki Adıma Geç")).toHaveCount(0);

  // 2. Retry and pass with 100% first-try natural
  await btn(page, "Diyaloğu Tekrar Dene").click();
  for (const turn of subway.turns) {
    const natural = turn.choices.find((c) => c.tone === "natural")!;
    await page
      .locator(".roleplay-choice")
      .filter({ hasText: natural.text })
      .click();
    await page.locator(".dock .primary").click();
  }
  await expect(
    page.getByRole("heading", { name: "Diyalog tamamlandı!" }),
  ).toBeVisible();
  await expect(btn(page, "Sıradaki Adıma Geç")).toBeVisible();

  await btn(page, "Yola Dön").click();
  // Ünite Sınavı is now unlocked & active on Yol!
  await expect(page.locator('[data-node-status="active"]')).toContainText(
    "Ünite Sınavı",
  );

  // Verify completed roleplay is replayable from Tekrar → Serbest Araçlar → Rol Yapma
  await openFreeToolsDrawer(page);
  await openPracticeMode(page, "Rol Yapma");
  const subwayCard = page
    .locator(".roleplay-hub-card")
    .filter({ hasText: "Metro Kartı ve Yol Tarifi" });
  await expect(subwayCard).toHaveAttribute("data-unlocked", "true");
  await expect(subwayCard).toContainText("Tamamlandı");
  await subwayCard.getByRole("button", { name: "Tekrar Oyna" }).click();
  await expect(page.locator(".roleplay-session")).toBeVisible();
  await btn(page, "Diyaloglara dön").click();

  // Verify ALL 6 JP N5 units place their Roleplay node right before Ünite Sınavı
  await switchLang(page, "jp");
  await btn(page, "Yol").click();
  await pickPlacementOption(page, "N5");
  await page.locator("#unit-0 .path-node").first().waitFor();
  for (const { unitIndex: u } of jpScenarios.filter(({ level }) => level === "N5")) {
    const labels = await page.locator(`#unit-${u} .path-node`).allInnerTexts();
    const jRpIdx = labels.findIndex((t) => /Rol · /.test(t));
    const jExamIdx = labels.findIndex((t) => /Ünite Sınavı/.test(t));
    expect(jRpIdx, `Missing JP roleplay in N5 unit ${u}`).toBeGreaterThan(-1);
    expect(jExamIdx).toBe(jRpIdx + 1);
  }

  // Open JP N5 Unit 0 Roleplay via seeded unlock -> check 丁寧語 note & Furigana/Romaji toggles
  await seedCompleted(page, [
    "jp/N5/0/cards",
    "jp/N5/0/cards-2",
    "jp/N5/0/cards-3",
    "jp/N5/0/cards-4",
    "jp/N5/0/cards-5",
    "jp/N5/0/cards-expansion-1",
    "jp/N5/0/cards-expansion-2",
    "jp/N5/0/cards-expansion-3",
    "jp/N5/0/jp/desu",
    "jp/N5/0/jp/ka-no",
    "jp/N5/0/jp/kore-sore-are",
    "jp/N5/0/reflex",
    "jp/N5/0/jp/introductions",
    "jp/N5/0/jp/convenience",
    "jp/N5/0/listen",
  ]);
  await page.reload();
  await page.locator('#unit-0 [data-node-kind="roleplay"]').click();
  await expect(page.locator(".roleplay-politeness")).toContainText("丁寧語");
  await expect(page.locator(".roleplay-romaji").first()).toBeVisible();
  await btn(page, "Romaji · Açık").click();
  await expect(page.locator(".roleplay-romaji")).toHaveCount(0);
  await btn(page, "Furigana · Açık").click();
  await expect(page.locator(".roleplay-furigana")).toHaveCount(0);
});

test("VoiceMirror records, plays Model→pause→User side-by-side, revokes blobs, hides in Silent Mode, and integrates cleanly", async ({
  page,
}) => {
  await mockVoiceMirrorAPIs(page, "ok");
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");

  // 1. Inside Shadowing: expand VoiceMirror, test speed toggle + record + re-record revoke + side-by-side
  await openPracticeMode(page, "Gölgeleme");
  await btn(page, "Kaydet & Yan Yana Dinle").click();
  const vm = page.locator('[data-testid="voice-mirror"]');
  await expect(vm).toBeVisible();

  // Modeli Dinle at 0.75×
  await vm.getByRole("button", { name: /^Model hızı:/ }).click();
  await vm.getByRole("button", { name: "Modeli Dinle" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __vm: { events: string[] } }).__vm.events,
      ),
    )
    .toEqual(expect.arrayContaining([expect.stringMatching(/^tts:0\.75:/)]));

  // Record 1 & stop early -> creates blob-1 & stops tracks
  await vm.getByRole("button", { name: "Konuş (3 sn)" }).click();
  await expect(vm.locator(".voice-mirror-ring")).toBeVisible();
  await vm.getByRole("button", { name: /^Durdur/ }).click();
  await expect(vm.getByRole("button", { name: "Yan Yana Dinle" })).toBeEnabled();

  // Re-record -> revokes blob-1!
  await vm.getByRole("button", { name: "Yeniden Kaydet" }).click();
  await vm.getByRole("button", { name: /^Durdur/ }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __vm: { revokedUrls: string[] } }).__vm
            .revokedUrls.length,
      ),
    )
    .toBeGreaterThanOrEqual(1);

  // Side-by-side playback: Model TTS -> ~0.5s pause -> User Audio
  await page.evaluate(() =>
    (window as unknown as { __vm: { clearEvents: () => void } }).__vm.clearEvents(),
  );
  await vm.getByRole("button", { name: "Yan Yana Dinle" }).click();
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const ev = (window as unknown as { __vm: { events: string[] } }).__vm
            .events;
          const ttsIdx = ev.findIndex((e) => e.startsWith("tts:"));
          const audioIdx = ev.findIndex((e) => e.startsWith("audio:play:"));
          return ttsIdx >= 0 && audioIdx > ttsIdx;
        }),
      { timeout: 5000 },
    )
    .toBe(true);

  const trackStops = await page.evaluate(
    () =>
      (window as unknown as { __vm: { getStats: () => { trackStops: number } } })
        .__vm.getStats().trackStops,
  );
  expect(trackStops).toBeGreaterThanOrEqual(2);

  // Toggle Silent Metro Mode ON -> VoiceMirror disappears immediately!
  await btn(page, "Sessiz Metro Modu").click();
  await expect(page.locator('[data-testid="voice-mirror"]')).toHaveCount(0);
  // Turn Silent Mode back OFF -> returns
  await btn(page, "Sessiz Metro Modu").click();
  await expect(page.locator('[data-testid="voice-mirror"]')).toBeVisible();

  // 2. Check VocabLesson & Session card back integrations
  await btn(page, "Yol").click();
  await page.locator('[data-node-status="active"]').click();
  await expect(page.locator('[data-testid="voice-mirror"]')).toBeVisible();
  await btn(page, "Yola dön").click();

  await openDeckBrowser(page);
  await page.locator(".decks .deck").first().click();
  await btn(page, "Cevabı Göster").click();
  await expect(page.locator('.card-dock [data-testid="voice-mirror"]')).toBeVisible();
});

test("VoiceMirror handles mic-denied and unsupported MediaRecorder without blocking", async ({
  page,
}) => {
  await mockVoiceMirrorAPIs(page, "denied");
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");
  await openPracticeMode(page, "Gölgeleme");
  await btn(page, "Kaydet & Yan Yana Dinle").click();
  await btn(page, "Konuş (3 sn)").click();
  await expect(page.locator(".voice-mirror-error")).toContainText(
    "Mikrofon izni verilmedi",
  );
  // Modeli Dinle remains completely usable
  await expect(btn(page, "Modeli Dinle")).toBeEnabled();

  // Fresh page with MediaRecorder unsupported
  const ctx = await page.context().browser()!.newContext();
  const p2 = await ctx.newPage();
  await mockVoiceMirrorAPIs(p2, "unsupported");
  await p2.goto("./");
  await p2.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(p2, "A1");
  await openPracticeMode(p2, "Gölgeleme");
  await btn(p2, "Kaydet & Yan Yana Dinle").click();
  await expect(p2.locator(".voice-mirror-error")).toContainText(
    "desteklenmiyor",
  );
  await expect(btn(p2, "Modeli Dinle")).toBeEnabled();
  await ctx.close();
});

test("Offline Airplane Mode reload, v1–v6 backup compatibility, and 0px overflow at 360x740 & 390x844", async ({
  page,
  context,
}) => {
  await mockVoiceMirrorAPIs(page, "ok");
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);

  await pickPlacementOption(page, "A1");
  await seedCompleted(page, [
    "en/A1/0/cards",
    "en/A1/0/cards-2",
    "en/A1/0/cards-3",
    "en/A1/0/cards-expansion-1",
    "en/A1/0/cards-expansion-2",
    "en/A1/0/en/to-be",
    "en/A1/0/en/present-simple",
    "en/A1/0/reflex",
    "en/A1/0/en/subway",
    "en/A1/0/en/coffee",
    "en/A1/0/listen",
    "en/A1/0/roleplay",
  ]);

  // Go offline & reload
  await context.setOffline(true);
  await page.reload();

  // Verify v6 backup preserves roleplay completion and v5/v1 restore cleanly
  await btn(page, "Profil").click();
  const dl = page.waitForEvent("download");
  await btn(page, "İlerlemeyi Yedekle (JSON İndir)").click();
  const v6Backup = JSON.parse(readFileSync(await (await dl).path(), "utf8"));
  expect(v6Backup.completed["en/A1/0/roleplay"]).toBe(true);

  page.on("dialog", (d) => void d.accept());
  const restoreJson = async (payload: unknown) => {
    const alert = page.waitForEvent("dialog", {
      predicate: (d) => d.type() === "alert",
    });
    await page.locator("input[type=file]").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(payload)),
    });
    expect((await alert).message()).toBe("Yedek geri yüklendi.");
  };

  const { placement: _p, unlockedLevel: _u, ...v5 } = v6Backup;
  await restoreJson({ ...v5, version: 5 });
  await restoreJson({
    version: 1,
    lang: "en",
    light: false,
    romaji: true,
    furigana: true,
    progress: {},
    history: { en: {}, jp: {} },
  });
  await restoreJson(v6Backup);

  // Re-open completed EN Roleplay & check 0px overflow at both 360x740 and 390x844
  for (const [width, height] of [
    [360, 740],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await openFreeToolsDrawer(page);
    await openPracticeMode(page, "Rol Yapma");
    await expectZeroOverflow(page);

    await page
      .locator(".roleplay-hub-card")
      .filter({ hasText: "Metro Kartı ve Yol Tarifi" })
      .getByRole("button", { name: "Tekrar Oyna" })
      .click();
    await expectZeroOverflow(page);

    // Pick natural answer and expand VoiceMirror inside coaching banner
    await page
      .locator(".roleplay-choice")
      .filter({ hasText: "Could I top up my subway card" })
      .click();
    await page
      .locator(".roleplay-coach")
      .getByRole("button", { name: "Sesli Söyle" })
      .click();
    await expectZeroOverflow(page);
    await btn(page, "Diyaloglara dön").click();

    // Shadowing with expanded VoiceMirror
    await openPracticeMode(page, "Gölgeleme");
    await btn(page, "Kaydet & Yan Yana Dinle").click();
    await expectZeroOverflow(page);

    // Session card back with expanded VoiceMirror
    await openDeckBrowser(page);
    await page.locator(".decks .deck").first().click();
    await btn(page, "Cevabı Göster").click();
    await page.locator('.card-dock button:has-text("Sesli Söyle")').click();
    await expectZeroOverflow(page);
    await btn(page, "Turu bitir").click();

    // VocabLesson with expanded VoiceMirror
    await btn(page, "Yol").click();
    await page.locator("#unit-0 .path-node").first().click();
    await page.locator('[data-testid="voice-mirror"] button').click();
    await expectZeroOverflow(page);
    await btn(page, "Yola dön").click();
  }
});

test("Release audit P1 regressions: usage-tip hints, Kanji 先/転 romaji, and cross-level Tekrar badge", async ({
  page,
  context,
}) => {
  // 1. Unit-level check on formatCardHint across all legacy phonetic decks vs A1/A2 expansion usage tips
  for (const deck of ["daily", "travel", "work", "shopping", "time", "feelings"]) {
    const cards = loadJson<Omit<Card, "id">[]>(`src/data/en/${deck}.json`);
    for (const c of cards) {
      expect(formatCardHint({ ...c, id: `${deck}/${c.front}` }, false)).toBe(
        `Yaklaşık okunuş · ${c.hint}`,
      );
    }
  }
  for (const deck of ["a1_expansion", "a2_expansion"]) {
    const cards = loadJson<Omit<Card, "id">[]>(`src/data/en/${deck}.json`);
    for (const c of cards) {
      const formatted = formatCardHint({ ...c, id: `${deck}/${c.front}` }, false);
      expect(formatted).toBe(`İpucu · ${c.hint}`);
      expect(formatted).not.toContain("Yaklaşık okunuş");
    }
  }

  // 2. Data integrity check on fixed Kanji 先 (N5) and 転 (N4)
  const n5Kanji = loadJson<WritingCharacter[]>("src/data/jp/kanji_writing_n5.json");
  const n4Kanji = loadJson<WritingCharacter[]>("src/data/jp/kanji_writing_n4.json");
  const saki = n5Kanji.find((k) => k.character === "先")!;
  const ten = n4Kanji.find((k) => k.character === "転")!;
  expect(saki.example.romaji).toBe("saki ni");
  expect(saki.example.translation).toBe("önce, önceden");
  expect(ten.example.romaji).toBe("jitensha tsuukin");
  expect(ten.example.translation).toBe("bisikletle işe gidip gelme");

  // 3. Live UI verification: A1 expansion VocabLesson & Session card back
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");

  const expStep = "en/A1/0/cards-expansion-1";
  const priorSteps = await page.locator(".path-node").evaluateAll(
    (nodes, stop) =>
      nodes
        .map(({ id }) => id.slice(5))
        .slice(0, nodes.findIndex(({ id }) => id === "node-" + stop)),
    expStep,
  );
  await seedCompleted(page, priorSteps);
  await page.reload();
  await page.locator(`[id="node-${expStep}"]`).click();
  await expect(page.locator(".teach-tip")).toHaveText(
    "İpucu · Telefonda da yüz yüze de kullanabilirsin.",
  );
  await btn(page, "Yola dön").click();

  await openDeckBrowser(page);
  await page.locator(".decks .deck").filter({ hasText: "Günlük Hayat" }).first().click();
  await btn(page, "Cevabı Göster").click();
  await expect(page.locator(".face")).toContainText("Yaklaşık okunuş · gud morninğ");
  await btn(page, "Turu bitir").click();

  await openDeckBrowser(page);
  await page
    .locator(".decks .deck")
    .filter({ hasText: "A1 · Günlük Temel İngilizce" })
    .first()
    .click();
  await btn(page, "Cevabı Göster").click();
  await expect(page.locator(".face")).toContainText(
    "İpucu · Telefonda da yüz yüze de kullanabilirsin.",
  );
  await expect(page.locator(".face")).not.toContainText("Yaklaşık okunuş");
  await btn(page, "Turu bitir").click();

  // 4. Live UI verification: Kanji 先 & 転 in DrawingBoard
  await switchLang(page, "jp");
  await btn(page, "Yol").click();
  await pickPlacementOption(page, "N5");
  await openPracticeMode(page, "Çizim");
  await page.getByRole("button", { name: /Değiştir/ }).click();
  await btn(page, "Kanji").click();
  await page.getByRole("searchbox").fill("先");
  await page.locator(".kanji-results button").filter({ hasText: "先" }).first().click();
  await expect(page.locator(".drawing-meta")).toContainText("saki ni");
  await expect(page.locator(".drawing-meta")).toContainText("önce, önceden");
  await expect(page.locator(".drawing-meta")).not.toContainText("ni önce");

  await page.getByRole("searchbox").fill("転");
  await page.locator(".kanji-results button").filter({ hasText: "転" }).first().click();
  await expect(page.locator(".drawing-meta")).toContainText("jitensha tsuukin");
  await expect(page.locator(".drawing-meta")).toContainText(
    "bisikletle işe gidip gelme",
  );
  await expect(page.locator(".drawing-meta")).not.toContainText(
    "tsuukin bisikletle",
  );

  // 5. Live UI verification: Tekrar due badge stays accurate on Yol and Profil even when lazy packs are unloaded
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
          const now = Date.now();
          state.placement = { en: "A1", jp: "N5" };
          state.unlockedLevel = { en: "B2", jp: "N4" };
          state.progress["n5_expansion/出る"] = {
            reps: 0,
            interval: 0,
            ease: 2.3,
            due: now - 1000,
          };
          state.progress["n5_daily_expansion/両親"] = {
            reps: 0,
            interval: 0,
            ease: 2.3,
            due: now + 60_000,
          };
          state.grammar.mistakes["jp/desu/1"] = { misses: 1, streak: 0 };
          state.progress["a1_expansion/hello"] = {
            reps: 1,
            interval: 1,
            ease: 2.5,
            due: now - 1000,
          };
          state.grammar.mistakes["en/perfect-vs-past/1"] = {
            misses: 1,
            streak: 0,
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
    localStorage.setItem("level/jp", "N4");
    localStorage.setItem("level/en", "B2");
  });

  // Fresh page on Yol (JP N4 — N5 lazy pack NOT loaded!) -> badge MUST immediately show 3
  const freshJp = await context.newPage();
  await freshJp.goto("./");
  await expect(freshJp.locator(".linear-path")).toBeVisible();
  await expect(freshJp.locator("nav .nav-badge")).toHaveText("3");

  // Reload directly on /profile in JP mode (zero N5–N1 packs loaded) -> badge MUST STILL show 3
  await freshJp.goto("./profile");
  await expect(freshJp.getByRole("heading", { name: "Profil" })).toBeVisible();
  await expect(freshJp.locator("nav .nav-badge")).toHaveText("3");

  // Switch to EN (B2 — A1/B1 lazy packs NOT loaded!) -> badge MUST immediately show 2 on Profil and Yol
  await switchLang(freshJp, "en");
  await expect(freshJp.locator("nav .nav-badge")).toHaveText("2");
  await btn(freshJp, "Yol").click();
  await expect(freshJp.locator(".linear-path")).toBeVisible();
  await expect(freshJp.locator("nav .nav-badge")).toHaveText("2");
  await btn(freshJp, "Tekrar").click();
  await expect(freshJp.locator("nav .nav-badge")).toHaveText("2");
  await freshJp.close();
});
