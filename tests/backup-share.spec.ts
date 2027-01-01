import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { btn, pickPlacementOption } from "./helpers";

const firstBackup = "2026-01-15T09:00:00.000Z";
const secondBackup = "2026-01-16T09:00:00.000Z";
const filename = "metrolingo-yedek-2026-01-15.json";
const shareLabel = "Yedeği Paylaş (Drive / WhatsApp)";
const downloadLabel = "İlerlemeyi Yedekle (JSON İndir)";
const reminder =
  "İlerlemeni kaybetmemek için tek tıkla Drive veya WhatsApp'a yedekle";

type SharedFile = {
  isFile: boolean;
  checkedSameFile: boolean;
  userActivation: boolean;
  name: string;
  type: string;
  title?: string;
  text?: string;
  payload: string;
};

declare global {
  interface Window {
    sharedBackup?: SharedFile;
  }
}

test.use({ timezoneId: "Europe/Istanbul" });

const backupCard = (page: Page) =>
  page.getByRole("region", { name: "Yedekleme" });

async function mockShare(
  page: Page,
  mode: "success" | "cancel" | "denied" | "unavailable",
) {
  await page.addInitScript((mode) => {
    let checkedFile: File | undefined;
    Object.defineProperty(navigator, "canShare", {
      value:
        mode === "unavailable"
          ? undefined
          : ({ files }: ShareData) => {
              checkedFile = files?.[0];
              return files?.length === 1;
            },
    });
    Object.defineProperty(navigator, "share", {
      async value({ files, title, text }: ShareData) {
        const [file] = files ?? [];
        const userActivation = navigator.userActivation.isActive;
        window.sharedBackup = {
          isFile: file instanceof File,
          checkedSameFile: checkedFile === file,
          userActivation,
          name: file.name,
          type: file.type,
          title,
          text,
          payload: await file.text(),
        };
        if (mode === "cancel")
          throw new DOMException("Cancelled", "AbortError");
        if (mode === "denied")
          throw new DOMException("File denied", "NotAllowedError");
      },
    });
  }, mode);
}

async function openProfile(page: Page) {
  await page.goto("./");
  await page.getByText("Çevrimdışı kullanıma hazır").waitFor();
  await pickPlacementOption(page, "A1");
  await btn(page, "Profil").click();
}

async function downloadWith(page: Page, label: string) {
  const downloaded = page.waitForEvent("download");
  await btn(page, label).click();
  return downloaded;
}

test("shares the same validated JSON File as the regular offline download", async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(firstBackup);
  await mockShare(page, "success");
  await openProfile(page);
  await context.setOffline(true);

  await expect(backupCard(page)).toContainText("Son yedek: Henüz yok");
  await btn(page, shareLabel).tap();
  await expect(backupCard(page).getByRole("status")).toContainText(
    "Yedek paylaşım uygulamasına gönderildi.",
  );
  await expect(backupCard(page).locator("time")).toHaveAttribute(
    "datetime",
    firstBackup,
  );
  const shared = await page.evaluate(() => window.sharedBackup);
  expect(shared).toMatchObject({
    isFile: true,
    checkedSameFile: true,
    userActivation: true,
    name: filename,
    type: "application/json",
    title: "MetroLingo Yedeği",
    text: "MetroLingo ilerleme yedeğim",
  });
  expect(JSON.parse(shared!.payload)).toMatchObject({
    version: 6,
    lang: "en",
    placement: { en: "A1" },
    progress: {},
  });

  await page.clock.setFixedTime(secondBackup);
  const downloaded = await downloadWith(page, downloadLabel);
  expect(downloaded.suggestedFilename()).toBe(
    "metrolingo-yedek-2026-01-16.json",
  );
  expect(await readFile(await downloaded.path(), "utf8")).toBe(shared!.payload);
  await expect(backupCard(page).locator("time")).toHaveAttribute(
    "datetime",
    secondBackup,
  );
  await page.reload();
  await expect(backupCard(page).locator("time")).toHaveAttribute(
    "datetime",
    secondBackup,
  );
});

test("treats AbortError as a silent cancellation without writing a backup timestamp", async ({
  page,
}) => {
  await mockShare(page, "cancel");
  await openProfile(page);
  let downloads = 0;
  page.on("download", () => downloads++);

  await btn(page, shareLabel).tap();
  await expect(btn(page, shareLabel)).toBeEnabled();
  expect(await page.evaluate(() => window.sharedBackup?.isFile)).toBe(true);
  await expect(backupCard(page).getByRole("status")).toBeEmpty();
  await page.reload();
  await expect(backupCard(page)).toContainText("Son yedek: Henüz yok");
  expect(downloads).toBe(0);
});

for (const mode of ["unavailable", "denied"] as const) {
  test(`downloads JSON when file sharing is ${mode}`, async ({ page }) => {
    await page.clock.setFixedTime(firstBackup);
    await mockShare(page, mode);
    await openProfile(page);

    const downloaded = await downloadWith(page, shareLabel);
    expect(downloaded.suggestedFilename()).toBe(filename);
    expect(
      JSON.parse(await readFile(await downloaded.path(), "utf8")),
    ).toMatchObject({
      version: 6,
      placement: { en: "A1" },
    });
    const status = backupCard(page).getByRole("status");
    await expect(status).toHaveText(
      mode === "unavailable"
        ? "Bu tarayıcı dosya paylaşımını desteklemiyor. Yedek JSON olarak indirildi."
        : "Yedek paylaşılamadı. Yedek JSON olarak indirildi.",
    );
    expect(await page.evaluate(() => window.sharedBackup?.name)).toBe(
      mode === "unavailable" ? undefined : filename,
    );
    await expect(backupCard(page).locator("time")).toHaveAttribute(
      "datetime",
      firstBackup,
    );
  });
}

test("shows the reminder only with progress and a backup at least seven days old", async ({
  page,
}) => {
  await page.clock.setFixedTime(firstBackup);
  await openProfile(page);
  await downloadWith(page, downloadLabel);
  await expect(backupCard(page).locator("time")).toHaveAttribute(
    "datetime",
    firstBackup,
  );

  const tip = backupCard(page).getByText(reminder, { exact: true });
  const sevenDaysLater = "2026-01-22T09:00:00.000Z";
  await page.clock.setFixedTime(sevenDaysLater);
  await page.reload();
  await expect(backupCard(page).locator("time")).toHaveAttribute(
    "datetime",
    firstBackup,
  );
  await expect(tip).toHaveCount(0);

  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("MetroLingo", 6);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("learning", "readwrite");
          const store = tx.objectStore("learning");
          const read = store.get("state");
          read.onsuccess = () => {
            const state = read.result;
            state.activity.en["2026-01-15"] = 1;
            store.put(state, "state");
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );

  await page.clock.setFixedTime("2026-01-22T08:59:59.999Z");
  await page.reload();
  await expect(backupCard(page).locator("time")).toHaveAttribute(
    "datetime",
    firstBackup,
  );
  await expect(tip).toHaveCount(0);
  await page.clock.setFixedTime(sevenDaysLater);
  await page.reload();
  await expect(tip).toBeVisible();

  await downloadWith(page, downloadLabel);
  await expect(backupCard(page).locator("time")).toHaveAttribute(
    "datetime",
    sevenDaysLater,
  );
  await expect(tip).toHaveCount(0);
});

for (const [width, height] of [
  [360, 740],
  [390, 844],
]) {
  test(`backup card has zero horizontal overflow at ${width}×${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openProfile(page);
    const card = backupCard(page);
    await card.scrollIntoViewIfNeeded();
    await expect(btn(page, shareLabel)).toBeVisible();
    await expect(btn(page, downloadLabel)).toBeVisible();
    await expect(
      card.getByText("Yedekten Geri Yükle (JSON Yükle)"),
    ).toBeVisible();
    expect(
      await card.evaluate((element) => {
        const root = document.documentElement;
        return {
          page: root.scrollWidth - root.clientWidth,
          card: element.scrollWidth - element.clientWidth,
          actions: [...element.querySelectorAll("button, label")].map(
            (action) => action.scrollWidth - action.clientWidth,
          ),
        };
      }),
    ).toEqual({ page: 0, card: 0, actions: [0, 0, 0] });
  });
}
