"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { DEFAULTS, SCENE_VARIANTS, run } = require("./kitchen-training.js");

const LOOP_DEFAULTS = {
  ...DEFAULTS,
  sessions: 25,
  scenes: 5,
  outputDir: path.join("training", "kitchen-loop")
};

function options(args) {
  const result = { ...LOOP_DEFAULTS };
  for (let i = 0; i < args.length; i++) {
    const value = args[i + 1];
    if (args[i] === "--sessions" && value) result.sessions = Number(value);
    if (args[i] === "--scenes" && value) result.scenes = Number(value);
    if (args[i] === "--output-dir" && value) result.outputDir = value;
  }
  if (!Number.isInteger(result.sessions) || result.sessions < 1) throw new Error("--sessions must be an integer >= 1");
  if (!Number.isInteger(result.scenes) || result.scenes < 1 || result.scenes > SCENE_VARIANTS.length) {
    throw new Error(`--scenes must be an integer from 1 to ${SCENE_VARIANTS.length}`);
  }
  return result;
}

function train(config = LOOP_DEFAULTS) {
  const outputDir = path.resolve(config.outputDir);
  fs.mkdirSync(outputDir, { recursive: true });
  const sessions = [];
  for (let index = 0; index < config.sessions; index++) {
    const variant = SCENE_VARIANTS[index % config.scenes];
    const sessionDir = path.join(outputDir, `session-${String(index + 1).padStart(2, "0")}-${variant.id}`);
    const report = run({ ...config, variant, outputDir: sessionDir });
    const passed = report.tracking.trackedFrames === report.tracking.expectedFrames &&
      report.tracking.blankFrameRejected &&
      report.tracking.meanPixelError < 1;
    sessions.push({
      session: index + 1,
      scene: variant.id,
      passed,
      trackedFrames: report.tracking.trackedFrames,
      expectedFrames: report.tracking.expectedFrames,
      meanPixelError: report.tracking.meanPixelError,
      blankFrameRejected: report.tracking.blankFrameRejected
    });
  }
  const summary = {
    sceneCount: config.scenes,
    sessionCount: sessions.length,
    passingSessions: sessions.filter((session) => session.passed).length,
    requiredPassingSessions: config.sessions,
    sessions,
    generatedAt: new Date().toISOString()
  };
  fs.writeFileSync(path.join(outputDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
  if (summary.passingSessions !== summary.requiredPassingSessions) {
    throw new Error(`Training loop passed ${summary.passingSessions}/${summary.requiredPassingSessions} sessions`);
  }
  return summary;
}

if (require.main === module) {
  const summary = train(options(process.argv.slice(2)));
  console.log(`Training loop passed ${summary.passingSessions}/${summary.requiredPassingSessions} sessions across ${summary.sceneCount} scenes`);
}

module.exports = { LOOP_DEFAULTS, options, train };
