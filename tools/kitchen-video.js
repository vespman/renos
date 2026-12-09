"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { sceneAt } = require("./kitchen-training.js");

const DEFAULTS = {
  width: 320,
  height: 240,
  fps: 10,
  durationSeconds: 5,
  outputDir: path.join("training", "kitchen-video")
};

const TRAJECTORIES = [
  {
    name: "wide-sweep",
    start: { x: -36, y: 0, yaw: -18 },
    end: { x: 36, y: -12, yaw: 18 }
  },
  {
    name: "counter-pass",
    start: { x: 36, y: -12, yaw: 18 },
    end: { x: -32, y: 18, yaw: -16 }
  },
  {
    name: "return-sweep",
    start: { x: -32, y: 18, yaw: -16 },
    end: { x: 0, y: 0, yaw: 0 }
  }
];

function interpolate(start, end, ratio) {
  return {
    x: start.x + (end.x - start.x) * ratio,
    y: start.y + (end.y - start.y) * ratio,
    yaw: start.yaw + (end.yaw - start.yaw) * ratio,
    heightMeters: 1.5 + Math.sin(ratio * Math.PI) * 0.1
  };
}

function angleView(frame, yaw) {
  const result = {
    width: frame.width,
    height: frame.height,
    data: new Uint8ClampedArray(frame.data.length)
  };
  const shear = Math.tan(yaw * Math.PI / 180) * 0.45;
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const sourceX = Math.round(x + (y - frame.height / 2) * shear);
      const target = (y * frame.width + x) * 4;
      if (sourceX < 0 || sourceX >= frame.width) {
        result.data[target] = 38;
        result.data[target + 1] = 42;
        result.data[target + 2] = 48;
        result.data[target + 3] = 255;
        continue;
      }
      const source = (y * frame.width + sourceX) * 4;
      result.data[target] = frame.data[source];
      result.data[target + 1] = frame.data[source + 1];
      result.data[target + 2] = frame.data[source + 2];
      result.data[target + 3] = 255;
    }
  }
  return result;
}

function scaleFrame(frame, scale) {
  const result = {
    width: Math.round(frame.width * scale),
    height: Math.round(frame.height * scale),
    data: new Uint8ClampedArray(Math.round(frame.width * scale) * Math.round(frame.height * scale) * 4)
  };
  for (let y = 0; y < result.height; y++) {
    for (let x = 0; x < result.width; x++) {
      const source = (Math.floor(y / scale) * frame.width + Math.floor(x / scale)) * 4;
      const target = (y * result.width + x) * 4;
      result.data[target] = frame.data[source];
      result.data[target + 1] = frame.data[source + 1];
      result.data[target + 2] = frame.data[source + 2];
      result.data[target + 3] = 255;
    }
  }
  return result;
}

function cropFrame(frame, centerX, centerY, width, height) {
  const result = {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4)
  };
  const left = Math.max(0, Math.min(frame.width - width, Math.round(centerX - width / 2)));
  const top = Math.max(0, Math.min(frame.height - height, Math.round(centerY - height / 2)));
  for (let y = 0; y < height; y++) {
    const sourceStart = ((top + y) * frame.width + left) * 4;
    const targetStart = y * width * 4;
    result.data.set(frame.data.subarray(sourceStart, sourceStart + width * 4), targetStart);
  }
  return result;
}

function renderCameraFrame(room, pose, width, height) {
  const viewport = cropFrame(room, room.width / 2 + pose.x, room.height / 2 + pose.y, width, height);
  return angleView(viewport, pose.yaw);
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

function encode(framesDir, outputFile, fps) {
  const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
  const result = spawnSync(ffmpeg, [
    "-hide_banner", "-loglevel", "error", "-y",
    "-framerate", String(fps),
    "-i", path.join(framesDir, "frame-%04d.ppm"),
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    outputFile
  ], { encoding: "utf8" });
  if (result.error) throw new Error(`Could not start ffmpeg: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${result.stderr || "unknown error"}`);
}

function generate(config = DEFAULTS) {
  const outputDir = path.resolve(config.outputDir);
  const frameCount = config.fps * config.durationSeconds;
  fs.mkdirSync(outputDir, { recursive: true });
  const room = scaleFrame(sceneAt(config.width, config.height, 0, 0), 1.5);
  const manifest = {
    scene: "simple interior kitchen",
    camera: {
      heightMeters: { min: 1.4, max: 1.6, intent: "person holding a phone camera 1-2 meters above the floor" },
      fps: config.fps,
      durationSeconds: config.durationSeconds,
      frameCount,
      dimensions: { width: config.width, height: config.height },
      note: "Synthetic yaw and translation are a training proxy; this is not a perspective or depth renderer."
    },
    surfaces: [
      { id: "back-wall", type: "wall", material: "paint", plane: "vertical" },
      { id: "window", type: "window", material: "glass", plane: "vertical" },
      { id: "counter", type: "countertop", material: "stone", plane: "horizontal" },
      { id: "upper-cabinets", type: "cabinet", material: "wood", plane: "vertical" },
      { id: "lower-cabinets", type: "cabinet", material: "wood", plane: "vertical" },
      { id: "floor", type: "floor", material: "tile", plane: "horizontal" }
    ],
    trajectories: []
  };

  for (const trajectory of TRAJECTORIES) {
    const trajectoryDir = fs.mkdtempSync(path.join(os.tmpdir(), "renos-kitchen-"));
    const poses = [];
    for (let index = 0; index < frameCount; index++) {
      const ratio = frameCount === 1 ? 0 : index / (frameCount - 1);
      const pose = interpolate(trajectory.start, trajectory.end, ratio);
      poses.push({ frame: index, timeSeconds: index / config.fps, ...pose });
      const frame = renderCameraFrame(room, pose, config.width, config.height);
      fs.writeFileSync(path.join(trajectoryDir, `frame-${String(index).padStart(4, "0")}.ppm`), ppm(frame));
    }
    const videoName = `${trajectory.name}.mp4`;
    encode(trajectoryDir, path.join(outputDir, videoName), config.fps);
    fs.rmSync(trajectoryDir, { recursive: true, force: true });
    manifest.trajectories.push({
      name: trajectory.name,
      durationSeconds: config.durationSeconds,
      frameCount,
      video: videoName,
      poses
    });
  }
  fs.writeFileSync(path.join(outputDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (require.main === module) {
  const manifest = generate();
  console.log(`Generated ${manifest.trajectories.length} five-second kitchen videos in ${path.resolve(DEFAULTS.outputDir)}`);
  console.log(`Camera height range: ${manifest.camera.heightMeters.min}-${manifest.camera.heightMeters.max}m`);
}

module.exports = { DEFAULTS, TRAJECTORIES, cropFrame, generate, interpolate, renderCameraFrame, scaleFrame };
