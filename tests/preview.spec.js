const { test, expect } = require("@playwright/test");

async function makeVideo(page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 120;
    const context = canvas.getContext("2d");
    const stream = canvas.captureStream(10);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
    const chunks = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    for (let frame = 0; frame < 10; frame++) {
      context.fillStyle = frame % 2 ? "#c04040" : "#4060c0";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((track) => track.stop());
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  });
  return Buffer.from(bytes);
}

async function expectPlayback(page) {
  await expect(page.locator("#preview")).toBeVisible();
  await expect(page.locator("#camera-status")).toHaveText("VIDEO DEMO");
  await expect.poll(() => page.locator("#camera").evaluate((video) => video.currentTime)).toBeGreaterThan(0);
  await expect.poll(() => page.locator("#preview").evaluate((canvas) => {
    const pixel = canvas.getContext("2d").getImageData(80, 60, 1, 1).data;
    return pixel[0] + pixel[1] + pixel[2];
  })).toBeGreaterThan(0);
}

test("online demo plays, edits, and records attributed metadata", async ({ page }) => {
  let requests = 0;
  let fixture;
  await page.route("https://upload.wikimedia.org/**", async (route) => {
    requests++;
    if (!fixture) return route.abort();
    await route.fulfill({
      status: 200,
      contentType: "video/webm",
      headers: { "access-control-allow-origin": "*" },
      body: fixture
    });
  });
  await page.goto("/");
  fixture = await makeVideo(page);
  expect(requests).toBe(0);
  await page.getByRole("button", { name: /try an online demo/i }).click();
  await expectPlayback(page);
  expect(requests).toBeGreaterThan(0);
  const preview = page.locator("#preview");
  for (const position of [{ x: 30, y: 30 }, { x: 80, y: 30 }, { x: 50, y: 80 }]) {
    await preview.click({ position });
  }
  await page.getByRole("button", { name: "Fill surface" }).click();
  await page.getByRole("button", { name: /start recording/i }).click();
  await expect(page.getByRole("button", { name: /stop & save/i })).toBeVisible();
  await page.locator("#brightness").fill("125");
  await page.waitForTimeout(500);
  const downloads = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: /stop & save/i }).click();
  await expect.poll(() => downloads.length).toBe(2);
  const video = downloads.find((download) => download.suggestedFilename().endsWith(".webm"));
  const metadata = downloads.find((download) => download.suggestedFilename().endsWith(".json"));
  expect(video).toBeTruthy();
  expect(metadata).toBeTruthy();
  const fs = require("node:fs/promises");
  expect((await fs.stat(await video.path())).size).toBeGreaterThan(0);
  const saved = JSON.parse(await fs.readFile(await metadata.path(), "utf8"));
  expect(saved.video).toBe(video.suggestedFilename());
  expect(saved.source).toBe("demo");
  expect(saved.attribution.author).toBe("Acabashi");
  expect(saved.attribution.license).toContain("creativecommons.org/licenses/by-sa/4.0");
  expect(saved.edits[0].settings.surface.filled).toBe(true);
  expect(saved.edits[0].settings.surface.points).toHaveLength(3);
  expect(saved.edits.some((edit) => edit.settings.brightness === 125)).toBe(true);
  await page.getByRole("button", { name: /stop preview/i }).click();
  await expect(page.locator("#preview")).toBeHidden();
  await page.locator("#video-file").setInputFiles(await video.path());
  await expectPlayback(page);
});

test("local video plays and can be stopped and restarted", async ({ page }) => {
  await page.goto("/");
  const fixture = await makeVideo(page);
  const input = page.locator("#video-file");
  for (let i = 0; i < 2; i++) {
    await input.setInputFiles({ name: "room.webm", mimeType: "video/webm", buffer: fixture });
    await expectPlayback(page);
    await page.getByRole("button", { name: /stop preview/i }).click();
    await expect(page.locator("#preview")).toBeHidden();
  }
});

test("unavailable online video fails without starting a preview", async ({ page }) => {
  await page.route("https://upload.wikimedia.org/**", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: /try an online demo/i }).click();
  await expect(page.locator("#status")).toContainText("Could not load this video");
  await expect(page.locator("#preview")).toBeHidden();
  await expect(page.getByRole("button", { name: /try an online demo/i })).toBeEnabled();
});

test("camera preview starts and releases its track", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 120;
    canvas.getContext("2d").fillRect(0, 0, 160, 120);
    window.testStream = canvas.captureStream(10);
    navigator.mediaDevices.getUserMedia = async () => window.testStream;
  });
  await page.getByRole("button", { name: /start camera/i }).click();
  await expect(page.locator("#preview")).toBeVisible();
  await expect(page.locator("#camera-status")).toHaveText("CAMERA ON");
  await page.getByRole("button", { name: /stop preview/i }).click();
  expect(await page.evaluate(() => window.testStream.getTracks().every((track) => track.readyState === "ended"))).toBe(true);
});

test("camera permission denial offers a retry", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("Denied", "NotAllowedError"); };
  });
  await page.getByRole("button", { name: /start camera/i }).click();
  await expect(page.locator("#status")).toContainText("Check camera permissions");
  await expect(page.getByRole("button", { name: /start camera/i })).toBeEnabled();
  await expect(page.locator("#preview")).toBeHidden();
});
