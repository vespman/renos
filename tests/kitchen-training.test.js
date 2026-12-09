const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { SCENE_VARIANTS, run } = require("../tools/kitchen-training.js");
const { train } = require("../tools/kitchen-training-loop.js");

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

test("passes five sessions for five smaller, recolored kitchen scenes", () => {
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "renos-kitchen-loop-"));
  const summary = train({ width: 160, height: 120, frames: 4, sessions: 25, scenes: 5, outputDir });

  assert.equal(SCENE_VARIANTS.length, 5);
  assert.equal(summary.sessionCount, 25);
  assert.equal(summary.passingSessions, 25);
  assert.equal(fs.existsSync(path.join(outputDir, "summary.json")), true);
  assert.equal(summary.sessions.filter((session) => session.scene === "warm-small").length, 5);
  assert.ok(summary.sessions.every((session) => session.passed));
});
