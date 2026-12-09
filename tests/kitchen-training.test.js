const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { run } = require("../tools/kitchen-training.js");

test("generates a reproducible kitchen sequence that exercises wall tracking", () => {
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "renos-kitchen-"));
  const report = run({ width: 160, height: 120, frames: 4, outputDir });

  assert.equal(report.scene, "simple interior kitchen");
  assert.equal(report.frames.length, 4);
  assert.equal(report.tracking.trackedFrames, 3);
  assert.deepEqual(report.tracking.lostFrames, []);
  assert.equal(report.tracking.blankFrameRejected, true);
  assert.ok(report.tracking.meanPixelError < 1);
  assert.equal(fs.readdirSync(outputDir).filter((name) => name.endsWith(".ppm")).length, 4);
  assert.ok(fs.existsSync(path.join(outputDir, "manifest.json")));
});
