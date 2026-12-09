"use strict";

const fs = require("node:fs");
const path = require("node:path");
const WallTracker = require("../wall-tracker.js");

const DEFAULTS = {
  width: 320,
  height: 240,
  frames: 8,
  outputDir: path.join("training", "kitchen")
};

function options(args) {
  const result = { ...DEFAULTS };
  for (let i = 0; i < args.length; i++) {
    const value = args[i + 1];
    if (args[i] === "--output-dir" && value) result.outputDir = value;
    if (args[i] === "--frames" && value) result.frames = Number(value);
    if (args[i] === "--width" && value) result.width = Number(value);
    if (args[i] === "--height" && value) result.height = Number(value);
  }
  if (!Number.isInteger(result.frames) || result.frames < 2) throw new Error("--frames must be an integer >= 2");
  if (!Number.isInteger(result.width) || result.width < 80) throw new Error("--width must be an integer >= 80");
  if (!Number.isInteger(result.height) || result.height < 80) throw new Error("--height must be an integer >= 80");
  return result;
}

function image(width, height) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function setPixel(frame, x, y, r, g, b) {
  if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return;
  const index = (y * frame.width + x) * 4;
  frame.data[index] = r;
  frame.data[index + 1] = g;
  frame.data[index + 2] = b;
  frame.data[index + 3] = 255;
}

function rectangle(frame, x0, y0, x1, y1, color) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) setPixel(frame, x, y, ...color);
  }
}

function line(frame, x0, y0, x1, y1, color) {
  const length = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let step = 0; step <= length; step++) {
    const ratio = length ? step / length : 0;
    setPixel(frame, Math.round(x0 + (x1 - x0) * ratio), Math.round(y0 + (y1 - y0) * ratio), ...color);
  }
}

function sceneAt(width, height, offsetX, offsetY) {
  const frame = image(width, height);
  const world = (x, y) => [x + offsetX, y + offsetY];
  rectangle(frame, 0, 0, width - 1, height - 1, [38, 42, 48]);

  const [wallX0, wallY0] = world(24, 20);
  const [wallX1, wallY1] = world(width - 25, height - 48);
  rectangle(frame, wallX0, wallY0, wallX1, wallY1, [207, 194, 172]);

  for (let y = 28; y < height - 55; y += 16) {
    for (let x = 32; x < width - 32; x += 16) {
      const shade = ((x * 17 + y * 31) % 18) - 9;
      rectangle(frame, ...world(x, y), ...world(x + 1, y + 1), [207 + shade, 194 + shade, 172 + shade]);
    }
  }
  for (let y = 30; y < height - 57; y++) {
    for (let x = 34; x < width - 34; x++) {
      const grain = ((x * 37 + y * 71 + x * y * 13) % 97) - 48;
      setPixel(frame, ...world(x, y), 207 + grain, 194 + grain, 172 + grain);
    }
  }

  rectangle(frame, ...world(42, 108), ...world(278, 177), [72, 82, 88]);
  rectangle(frame, ...world(42, 104), ...world(278, 112), [112, 119, 116]);
  rectangle(frame, ...world(55, 119), ...world(120, 171), [134, 101, 75]);
  rectangle(frame, ...world(132, 119), ...world(197, 171), [134, 101, 75]);
  rectangle(frame, ...world(209, 119), ...world(265, 171), [134, 101, 75]);
  line(frame, ...world(128, 119), ...world(128, 171), [45, 50, 54]);
  line(frame, ...world(205, 119), ...world(205, 171), [45, 50, 54]);

  rectangle(frame, ...world(95, 40), ...world(224, 96), [104, 151, 174]);
  rectangle(frame, ...world(101, 46), ...world(218, 90), [153, 202, 220]);
  line(frame, ...world(159, 46), ...world(159, 90), [91, 135, 155]);
  line(frame, ...world(101, 68), ...world(218, 68), [91, 135, 155]);

  rectangle(frame, ...world(232, 62), ...world(263, 103), [164, 164, 154]);
  rectangle(frame, ...world(237, 68), ...world(258, 96), [52, 58, 61]);
  rectangle(frame, ...world(68, 128), ...world(108, 157), [184, 188, 184]);
  rectangle(frame, ...world(76, 136), ...world(100, 149), [72, 84, 83]);

  for (const x of [70, 147, 224]) {
    rectangle(frame, ...world(x, 137), ...world(x + 3, 153), [220, 187, 94]);
  }
  return frame;
}

function ppm(frame) {
  const header = Buffer.from(`P6\n${frame.width} ${frame.height}\n255\n`);
  const pixels = Buffer.alloc(frame.width * frame.height * 3);
  for (let source = 0, target = 0; source < frame.data.length; source += 4) {
    pixels[target++] = frame.data[source];
    pixels[target++] = frame.data[source + 1];
    pixels[target++] = frame.data[source + 2];
  }
  return Buffer.concat([header, pixels]);
}

function writeFrame(outputDir, index, frame) {
  const name = `frame-${String(index).padStart(3, "0")}.ppm`;
  fs.writeFileSync(path.join(outputDir, name), ppm(frame));
  return name;
}

function run(config = DEFAULTS) {
  const outputDir = path.resolve(config.outputDir);
  fs.mkdirSync(outputDir, { recursive: true });
  const wall = [
    { x: 32, y: 28 },
    { x: config.width - 32, y: 28 },
    { x: config.width - 32, y: config.height - 65 },
    { x: 32, y: config.height - 65 }
  ];
  const offsets = Array.from({ length: config.frames }, (_, index) => ({
    x: index * 2,
    y: Math.round(index * 0.8)
  }));
  const first = sceneAt(config.width, config.height, 0, 0);
  const tracker = WallTracker.create(first, wall);
  if (!tracker) throw new Error("Could not initialize wall tracker on the kitchen scene");

  const samples = [{ file: writeFrame(outputDir, 0, first), offset: offsets[0] }];
  const errors = [];
  for (let index = 1; index < offsets.length; index++) {
    const frame = sceneAt(config.width, config.height, offsets[index].x, offsets[index].y);
    const observed = WallTracker.update(tracker, frame);
    const expected = offsets[index];
    if (!observed) {
      errors.push({ frame: index, expected, observed: null });
    } else {
      errors.push({
        frame: index,
        expected,
        observed,
        error: Math.hypot(observed.x - expected.x, observed.y - expected.y)
      });
    }
    samples.push({ file: writeFrame(outputDir, index, frame), offset: expected });
  }
  const lostFrame = sceneAt(config.width, config.height, offsets.at(-1).x, offsets.at(-1).y);
  lostFrame.data.fill(128);
  const lostFrameResult = WallTracker.update(tracker, lostFrame);
  const successful = errors.filter((entry) => entry.observed);
  const meanError = successful.length
    ? successful.reduce((sum, entry) => sum + entry.error, 0) / successful.length
    : null;
  const report = {
    scene: "simple interior kitchen",
    generatedAt: new Date().toISOString(),
    width: config.width,
    height: config.height,
    frames: samples,
    tracking: {
      expectedFrames: errors.length,
      trackedFrames: successful.length,
      lostFrames: errors.filter((entry) => !entry.observed).map((entry) => entry.frame),
      meanPixelError: meanError,
      details: errors,
      blankFrameRejected: lostFrameResult === null
    }
  };
  fs.writeFileSync(path.join(outputDir, "manifest.json"), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (require.main === module) {
  const report = run(options(process.argv.slice(2)));
  console.log(`Generated ${report.frames.length} kitchen frames in ${path.dirname(path.resolve(DEFAULTS.outputDir))}`);
  console.log(`Tracked ${report.tracking.trackedFrames}/${report.tracking.expectedFrames} motion frames`);
  console.log(`Mean pixel error: ${report.tracking.meanPixelError?.toFixed(3) ?? "n/a"}`);
  console.log(`Blank-frame rejection: ${report.tracking.blankFrameRejected ? "passed" : "failed"}`);
}

module.exports = { DEFAULTS, sceneAt, run };
