const { test, expect } = require("@playwright/test");
const fs = require("node:fs/promises");

async function makeWallVideo(page, loseTracking = false) {
  const bytes = await page.evaluate(async (lose) => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 120;
    const context = canvas.getContext("2d");
    const texture = document.createElement("canvas");
    texture.width = 160;
    texture.height = 120;
    const pixels = texture.getContext("2d");
    pixels.fillStyle = "#888";
    pixels.fillRect(0, 0, 160, 120);
    let seed = 1234;
    for (let y = 12; y < 108; y += 4) {
      for (let x = 12; x < 148; x += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const shade = seed >>> 24;
        pixels.fillStyle = `rgb(${shade},${shade},${shade})`;
        pixels.fillRect(x, y, 4, 4);
      }
    }
    const stream = canvas.captureStream(10);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8" });
    const chunks = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    for (let i = 0; i < 15; i++) {
      context.fillStyle = "#888";
      context.fillRect(0, 0, 160, 120);
      if (!lose || i < 8) context.drawImage(texture, Math.floor(i / 5), 0);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((track) => track.stop());
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  }, loseTracking);
  return Buffer.from(bytes);
}

async function selectWall(page, fixture) {
  await page.locator("#wall-file").setInputFiles({ name: "wall.webm", mimeType: "video/webm", buffer: fixture });
  const canvas = page.locator("#wall-canvas");
  await expect(canvas).toBeVisible();
  for (const position of [{ x: 15, y: 15 }, { x: 140, y: 15 }, { x: 140, y: 105 }, { x: 15, y: 105 }]) {
    await canvas.click({ position });
  }
}

test("short wall clip renders a local video and motion metadata", async ({ page }) => {
  await page.goto("/wall.html");
  const fixture = await makeWallVideo(page);
  await selectWall(page, fixture);
  await page.getByLabel("Style").selectOption("sunlit");
  const downloads = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Render glowup" }).click();
  await expect(page.locator("#wall-status")).toContainText("Glowup rendered locally", { timeout: 15000 });
  await expect.poll(() => downloads.length).toBe(2);
  const video = downloads.find((download) => download.suggestedFilename().endsWith(".webm"));
  const metadata = downloads.find((download) => download.suggestedFilename().endsWith(".json"));
  expect(video).toBeTruthy();
  expect((await fs.stat(await video.path())).size).toBeGreaterThan(0);
  const data = JSON.parse(await fs.readFile(await metadata.path(), "utf8"));
  expect(data.video).toBe(video.suggestedFilename());
  expect(data.corners).toHaveLength(4);
  expect(data.style).toBe("sunlit");
  expect(data.offsets.length).toBeGreaterThan(1);
  expect(data.offsets.some((offset) => offset.x > 0)).toBe(true);
  await page.locator("#wall-file").setInputFiles(await video.path());
  await expect(page.locator("#wall-canvas")).toBeVisible();
  await expect(page.locator("#wall-status")).toContainText("Tap four corners");
});

test("tracking loss discards the incomplete output", async ({ page }) => {
  await page.goto("/wall.html");
  const fixture = await makeWallVideo(page, true);
  await selectWall(page, fixture);
  const downloads = [];
  page.on("download", (download) => downloads.push(download));
  await page.getByRole("button", { name: "Render glowup" }).click();
  await expect(page.locator("#wall-status")).toContainText("Tracking lost", { timeout: 15000 });
  expect(downloads).toHaveLength(0);
  await expect(page.getByRole("button", { name: "Render glowup" })).toBeEnabled();
});

test("invalid corner order is rejected", async ({ page }) => {
  await page.goto("/wall.html");
  await page.locator("#wall-file").setInputFiles({ name: "wall.webm", mimeType: "video/webm", buffer: await makeWallVideo(page) });
  const canvas = page.locator("#wall-canvas");
  await expect(canvas).toBeVisible();
  for (const position of [{ x: 15, y: 15 }, { x: 140, y: 105 }, { x: 140, y: 15 }, { x: 15, y: 105 }]) {
    await canvas.click({ position });
  }
  await expect(page.locator("#wall-status")).toContainText("convex wall");
  await expect(page.getByRole("button", { name: "Render glowup" })).toBeDisabled();
});
