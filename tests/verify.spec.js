const { test, expect, devices } = require("@playwright/test");
const { pathToFileURL } = require("node:url");
const path = require("node:path");

test.use({ ...devices["iPhone 13"], browserName: "chromium" });

test("phone-sized browser runs checks locally without requests and can rerun", async ({ page }) => {
  await page.goto("/wall.html");
  await page.getByRole("link", { name: /on-device tracker checks/i }).click();
  await page.context().setOffline(true);
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(page.getByRole("status")).toContainText("4 of 4 checks passed");
  await expect(page.locator("#check-results li")).toHaveCount(4);
  await expect(page.getByRole("status")).toContainText("Synthetic checks only");
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(page.locator("#check-results li")).toHaveCount(4);
  expect(requests).toEqual([]);
});

test("failed checks are reported and do not claim a pass", async ({ page }) => {
  await page.goto("/verify.html");
  await page.evaluate(() => { WallTracker.update = () => null; });
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(page.getByRole("status")).toContainText("3 of 4 checks passed");
  await expect(page.getByRole("status")).toContainText("do not rely");
  await expect(page.locator("#check-results")).toContainText("FAIL — Track known translation");
  await expect(page.getByRole("button", { name: "Run checks" })).toBeEnabled();
});

test("verification works from local files without a server", async ({ page }) => {
  await page.goto(pathToFileURL(path.resolve(__dirname, "../verify.html")).href);
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(page.getByRole("status")).toContainText("4 of 4 checks passed");
});
