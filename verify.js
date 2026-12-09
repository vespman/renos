"use strict";

const checkButton = document.getElementById("run-checks");
const checkStatus = document.getElementById("check-status");
const checkResults = document.getElementById("check-results");
const testWall = [{ x: 10, y: 10 }, { x: 70, y: 10 }, { x: 70, y: 70 }, { x: 10, y: 70 }];

function testFrame(dx = 0, dy = 0, mode = "texture") {
  const width = 80, height = 80;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = x - dx, sy = y - dy;
      let value = 128;
      if (mode === "repeated") value = (x % 2 === y % 2) ? 255 : 0;
      else if (mode === "texture" && sx >= 15 && sx < 65 && sy >= 15 && sy < 65) {
        value = (sx * 37 + sy * 71 + sx * sy * 13) % 256;
      }
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function requireCheck(condition, message) {
  if (!condition) throw new Error(message);
}

const checks = [
  ["Track known translation", () => {
    const tracker = WallTracker.create(testFrame(), testWall);
    requireCheck(tracker, "Could not initialize on textured wall.");
    for (const [x, y] of [[3, -2], [6, -1]]) {
      const offset = WallTracker.update(tracker, testFrame(x, y));
      requireCheck(offset && offset.x === x && offset.y === y, `Expected offset (${x}, ${y}).`);
    }
  }],
  ["Reject a textureless wall", () => {
    requireCheck(!WallTracker.create(testFrame(0, 0, "blank"), testWall), "Textureless wall was accepted.");
  }],
  ["Detect lost texture", () => {
    const tracker = WallTracker.create(testFrame(), testWall);
    requireCheck(tracker && !WallTracker.update(tracker, testFrame(0, 0, "blank")), "Lost texture was not rejected.");
  }],
  ["Reject ambiguous repeated texture", () => {
    const frame = testFrame(0, 0, "repeated");
    const tracker = WallTracker.create(frame, testWall);
    requireCheck(tracker && !WallTracker.update(tracker, frame), "Ambiguous texture was not rejected.");
  }]
];

checkButton.addEventListener("click", async () => {
  checkButton.disabled = true;
  checkResults.replaceChildren();
  checkStatus.textContent = "Running checks on this device…";
  await new Promise((resolve) => setTimeout(resolve, 0));
  let passed = 0;
  for (const [name, run] of checks) {
    const item = document.createElement("li");
    try {
      run();
      item.textContent = `PASS — ${name}`;
      passed++;
    } catch (error) {
      item.textContent = `FAIL — ${name}: ${error.message || "Unexpected error."}`;
    }
    checkResults.append(item);
  }
  checkStatus.textContent = `${passed} of ${checks.length} checks passed. ${passed === checks.length ? "Synthetic checks only; inspect real footage separately." : "One or more checks failed; do not rely on this tracker."}`;
  checkButton.disabled = false;
});
