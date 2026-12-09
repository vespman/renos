"use strict";

const video = document.getElementById("slam-video");
const canvas = document.getElementById("slam-canvas");
const context = canvas.getContext("2d", { willReadFrequently: true });
const fileInput = document.getElementById("slam-video-file");
const status = document.getElementById("slam-status");
const placeholder = document.getElementById("slam-placeholder");
const widthInput = document.getElementById("window-width");
const heightInput = document.getElementById("window-height");
const wireframeDownload = document.getElementById("wireframe-download");
const logDownload = document.getElementById("log-download");
let sourceUrl = null;
let ready = false;
let corners = [];
let tracker = null;
let referenceSize = null;
let running = false;
let wireframe = null;
const log = new LocalFileLog.LocalFileLog({ scope: "slam-ar-window-coaching" });
let lastLoggedTime = -1;

function drawCorners() {
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  context.lineWidth = 2;
  context.strokeStyle = "#fff";
  context.fillStyle = "#fff";
  if (!corners.length) return;
  context.beginPath();
  corners.forEach((point, index) => {
    if (index) context.lineTo(point.x, point.y);
    else context.moveTo(point.x, point.y);
  });
  if (corners.length === 4) context.closePath();
  context.stroke();
  for (const point of corners) {
    context.beginPath();
    context.arc(point.x, point.y, 4, 0, Math.PI * 2);
    context.fill();
  }

  wireframeDownload.addEventListener("click", () => {
    if (!wireframe) return;
    const blob = new Blob([JSON.stringify(wireframe, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "window-wireframe-pointcloud.json";
    link.click();
    URL.revokeObjectURL(url);
    log.append("wireframe_exported", { points: wireframe.points.length, observations: wireframe.observations.length });
  });

  logDownload.addEventListener("click", () => {
    log.append("training_log_exported", { records: log.records.length });
    log.download();
  });
}

function transformed(point, matrix) {
  return {
    x: matrix[0] * point.x + matrix[2] * point.y + matrix[4],
    y: matrix[1] * point.x + matrix[3] * point.y + matrix[5]
  };
  wireframe = WireframePointCloud.createWindow(Number(widthInput.value), Number(heightInput.value));
  log.append("wireframe_created", {
    points: wireframe.points.length,
    surfaces: wireframe.surfaces.length,
    widthMeters: Number(widthInput.value),
    heightMeters: Number(heightInput.value)
  });
  wireframeDownload.disabled = false;
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function drawOverlay(pose) {
  const points = corners.map((point) => transformed(point, pose.matrix));
  context.beginPath();
  points.forEach((point, index) => {
    if (index) context.lineTo(point.x, point.y);
    else context.moveTo(point.x, point.y);
  });
  context.closePath();
  context.lineWidth = 3;
  context.strokeStyle = "#54f2a2";
  context.fillStyle = "rgba(84, 242, 162, 0.12)";
  context.fill();
  context.stroke();
  const widthMeters = Number(widthInput.value);
  const heightMeters = Number(heightInput.value);
  const widthPixels = (distance(points[0], points[1]) + distance(points[3], points[2])) / 2;
  const heightPixels = (distance(points[0], points[3]) + distance(points[1], points[2])) / 2;
  const width = widthMeters * widthPixels / referenceSize.widthPixels;
  const height = heightMeters * heightPixels / referenceSize.heightPixels;
  const label = `Window ${width.toFixed(2)}m × ${height.toFixed(2)}m  |  ${pose.inliers.length}/${pose.matches.length} features`;
  const x = Math.max(8, Math.min(canvas.width - 250, points[0].x));
  const y = Math.max(24, points[0].y - 10);
  context.font = "bold 14px sans-serif";
  const textWidth = context.measureText(label).width;
  context.fillStyle = "rgba(7, 18, 24, 0.85)";
  context.fillRect(x - 6, y - 18, textWidth + 12, 24);
  context.fillStyle = "#54f2a2";
  context.fillText(label, x, y);
  status.textContent = `Tracking window. ${label}.`;
}

function render() {
  if (!running) return;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const pose = tracker && SlamAR.update(tracker, context.getImageData(0, 0, canvas.width, canvas.height));
  if (pose) {
    const timeMs = Math.round(video.currentTime * 1000);
    WireframePointCloud.addObservation(wireframe, {
      timeMs,
      inliers: pose.inliers.length,
      matrix: pose.matrix
    });
    if (timeMs !== lastLoggedTime) {
      log.append("tracking_observation", { timeMs, inliers: pose.inliers.length, matches: pose.matches.length });
      lastLoggedTime = timeMs;
    }
    drawOverlay(pose);
  }
  else status.textContent = "Tracking lost. Stop and choose a steadier clip with visible window texture.";
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(render);
  else requestAnimationFrame(render);
}

function beginTracking() {
  const left = Math.min(...corners.map((point) => point.x));
  const right = Math.max(...corners.map((point) => point.x));
  const top = Math.min(...corners.map((point) => point.y));
  const bottom = Math.max(...corners.map((point) => point.y));
  tracker = SlamAR.create(context.getImageData(0, 0, canvas.width, canvas.height), { left, top, right, bottom });
  if (!tracker) {
    status.textContent = "No distinctive window texture found. Choose a window with visible frame or pane detail.";
    return;
  }
  referenceSize = {
    widthPixels: (distance(corners[0], corners[1]) + distance(corners[3], corners[2])) / 2,
    heightPixels: (distance(corners[0], corners[3]) + distance(corners[1], corners[2])) / 2
  };
  video.currentTime = 0;
  video.play();
  running = true;
  status.textContent = "Tracking window locally...";
  render();
}

fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  if (!file) return;
  if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  sourceUrl = URL.createObjectURL(file);
  corners = [];
  tracker = null;
  running = false;
  ready = false;
  video.src = sourceUrl;
  video.load();
  try {
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = reject;
    });
    const scale = Math.min(1, 640 / video.videoWidth, 480 / video.videoHeight);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    video.currentTime = 0;
    drawCorners();
    canvas.hidden = false;
    placeholder.hidden = true;
    ready = true;
    status.textContent = "Click the four window corners clockwise from the top-left.";
  } catch {
    status.textContent = "Could not load this video. Choose a supported local video.";
  } finally {
    video.onloadeddata = null;
    video.onerror = null;
    fileInput.value = "";
  }
});

canvas.addEventListener("click", (event) => {
  if (!ready || running || corners.length === 4) return;
  const rect = canvas.getBoundingClientRect();
  corners.push({
    x: (event.clientX - rect.left) * canvas.width / rect.width,
    y: (event.clientY - rect.top) * canvas.height / rect.height
  });
  drawCorners();
  if (corners.length < 4) {
    status.textContent = `Window corner ${corners.length} of 4 selected.`;
    return;
  }
  beginTracking();
});
