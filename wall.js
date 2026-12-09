"use strict";

const wallVideo = document.getElementById("wall-video");
const wallCanvas = document.getElementById("wall-canvas");
const wallContext = wallCanvas.getContext("2d", { willReadFrequently: true });
const wallFile = document.getElementById("wall-file");
const wallStatus = document.getElementById("wall-status");
const wallClear = document.getElementById("wall-clear");
const wallRender = document.getElementById("wall-render");
let wallUrl = null;
let wallReady = false;
let wallBusy = false;
let corners = [];

function buttons() {
  wallClear.disabled = wallBusy || !corners.length;
  wallRender.disabled = wallBusy || !wallReady || corners.length !== 4;
  wallFile.disabled = wallBusy;
}

function validCorners(points) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = points[i], b = points[(i + 1) % 4], c = points[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 20 || (sign && Math.sign(cross) !== sign)) return false;
    sign = Math.sign(cross);
  }
  return true;
}

function firstFrame() {
  wallContext.drawImage(wallVideo, 0, 0, wallCanvas.width, wallCanvas.height);
  if (!corners.length) return;
  wallContext.beginPath();
  corners.forEach((point, index) => {
    if (index) wallContext.lineTo(point.x, point.y);
    else wallContext.moveTo(point.x, point.y);
  });
  if (corners.length === 4) wallContext.closePath();
  wallContext.lineWidth = 2;
  wallContext.strokeStyle = "#fff";
  wallContext.stroke();
  for (const point of corners) {
    wallContext.beginPath();
    wallContext.arc(point.x, point.y, 3, 0, Math.PI * 2);
    wallContext.fillStyle = "#fff";
    wallContext.fill();
  }
}

wallFile.addEventListener("change", async () => {
  const file = wallFile.files[0];
  if (!file) return;
  wallBusy = true;
  wallReady = false;
  corners = [];
  buttons();
  wallCanvas.hidden = true;
  wallVideo.pause();
  wallVideo.removeAttribute("src");
  wallVideo.load();
  if (wallUrl) URL.revokeObjectURL(wallUrl);
  wallUrl = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      wallVideo.onloadeddata = resolve;
      wallVideo.onerror = reject;
      wallVideo.src = wallUrl;
      wallVideo.load();
    });
    if (!Number.isFinite(wallVideo.duration) || wallVideo.duration <= 0 || wallVideo.duration > 15 ||
        !wallVideo.videoWidth || !wallVideo.videoHeight) {
      throw new Error("Choose a supported video no longer than 15 seconds.");
    }
    const scale = Math.min(1, 320 / wallVideo.videoWidth, 320 / wallVideo.videoHeight);
    wallCanvas.width = Math.round(wallVideo.videoWidth * scale);
    wallCanvas.height = Math.round(wallVideo.videoHeight * scale);
    firstFrame();
    wallReady = true;
    wallCanvas.hidden = false;
    document.getElementById("wall-placeholder").hidden = true;
    wallStatus.textContent = "Tap four corners around the wall, in order.";
  } catch (error) {
    wallStatus.textContent = error.message || "Could not load this video. Try a supported format.";
    document.getElementById("wall-placeholder").hidden = false;
    URL.revokeObjectURL(wallUrl);
    wallUrl = null;
    wallVideo.removeAttribute("src");
    wallVideo.load();
  } finally {
    wallVideo.onloadeddata = null;
    wallVideo.onerror = null;
    wallFile.value = "";
    wallBusy = false;
    buttons();
  }
});

wallCanvas.addEventListener("click", (event) => {
  if (!wallReady || wallBusy || corners.length === 4) return;
  const rect = wallCanvas.getBoundingClientRect();
  corners.push({
    x: (event.clientX - rect.left) * wallCanvas.width / rect.width,
    y: (event.clientY - rect.top) * wallCanvas.height / rect.height
  });
  if (corners.length === 4 && !validCorners(corners)) {
    corners = [];
    firstFrame();
    wallStatus.textContent = "Select four distinct corners in order around a convex wall.";
    buttons();
    return;
  }
  firstFrame();
  wallStatus.textContent = corners.length === 4 ? "Choose your glowup options, then render." : `Corner ${corners.length} of 4 selected.`;
  buttons();
});

wallClear.addEventListener("click", () => {
  corners = [];
  firstFrame();
  wallStatus.textContent = "Tap four corners around the wall, in order.";
  buttons();
});

function saveWallFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

wallRender.addEventListener("click", async () => {
  if (!wallReady || wallBusy || corners.length !== 4) return;
  if (typeof MediaRecorder === "undefined" || !wallCanvas.captureStream) {
    wallStatus.textContent = "Video rendering is not supported in this browser.";
    return;
  }
  wallBusy = true;
  buttons();
  let output, recorder;
  let chunks = [];
  let recordingError = false;
  try {
    wallVideo.currentTime = 0;
    if (wallVideo.seeking) await new Promise((resolve, reject) => {
      wallVideo.addEventListener("seeked", resolve, { once: true });
      wallVideo.addEventListener("error", reject, { once: true });
    });
    wallContext.drawImage(wallVideo, 0, 0, wallCanvas.width, wallCanvas.height);
    const tracker = WallTracker.create(wallContext.getImageData(0, 0, wallCanvas.width, wallCanvas.height), corners);
    if (!tracker) throw new Error("No distinctive texture inside the wall. Choose a textured wall or another clip.");
    const color = document.getElementById("wall-color").value;
    const opacity = Number(document.getElementById("wall-opacity").value) / 100;
    const style = document.getElementById("wall-style").value;
    const edits = [{ timeMs: 0, x: 0, y: 0 }];
    function paintFrame(offset) {
      if (style === "sunlit") {
        wallContext.filter = "brightness(1.12) saturate(1.3) sepia(0.12) contrast(1.06)";
        wallContext.drawImage(wallVideo, 0, 0, wallCanvas.width, wallCanvas.height);
        wallContext.filter = "none";
      }
      wallContext.beginPath();
      corners.forEach((point, index) => {
        if (index) wallContext.lineTo(point.x + offset.x, point.y + offset.y);
        else wallContext.moveTo(point.x + offset.x, point.y + offset.y);
      });
      wallContext.closePath();
      wallContext.globalAlpha = opacity;
      wallContext.fillStyle = color;
      wallContext.fill();
      wallContext.globalAlpha = 1;
    }
    paintFrame({ x: 0, y: 0 });
    output = wallCanvas.captureStream(30);
    recorder = new MediaRecorder(output);
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { recordingError = true; };
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    await wallVideo.play();
    wallStatus.textContent = "Rendering locally. Keep this page visible until it finishes.";
    let lastTime = -1;
    await new Promise((resolve, reject) => {
      function frame() {
        if (document.hidden || wallVideo.error) return reject(new Error("Rendering interrupted. Keep the page visible and try again."));
        if (wallVideo.currentTime !== lastTime && wallVideo.readyState >= 2) {
          wallContext.drawImage(wallVideo, 0, 0, wallCanvas.width, wallCanvas.height);
          if (lastTime >= 0 && wallVideo.currentTime - lastTime > 0.3) {
            return reject(new Error("Too many frames skipped. No video saved; try again on a faster device."));
          }
          const offset = WallTracker.update(tracker, wallContext.getImageData(0, 0, wallCanvas.width, wallCanvas.height));
          if (!offset) return reject(new Error("Tracking lost. No video saved; try a shorter, steadier clip with visible texture."));
          paintFrame(offset);
          lastTime = wallVideo.currentTime;
          edits.push({ timeMs: Math.round(lastTime * 1000), x: offset.x, y: offset.y });
        }
        if (wallVideo.ended) return resolve();
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    recorder.stop();
    await stopped;
    if (recordingError || !chunks.length) throw new Error("Recording failed. No video was saved.");
    const type = recorder.mimeType || "video/webm";
    const extension = type.includes("mp4") ? "mp4" : "webm";
    const name = `renos-wall-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    saveWallFile(new Blob(chunks, { type }), `${name}.${extension}`);
    saveWallFile(new Blob([JSON.stringify({ version: 1, video: `${name}.${extension}`, width: wallCanvas.width, height: wallCanvas.height, corners, style, color, opacity, offsets: edits }, null, 2)], { type: "application/json" }), `${name}.json`);
    wallStatus.textContent = "Glowup rendered locally. Allow both video and metadata downloads if prompted.";
  } catch (error) {
    chunks = [];
    if (recorder && recorder.state !== "inactive") recorder.stop();
    wallStatus.textContent = error.message || "Rendering failed. No video was saved.";
  } finally {
    wallVideo.pause();
    if (output) output.getTracks().forEach((track) => track.stop());
    wallVideo.currentTime = 0;
    wallVideo.addEventListener("seeked", () => { if (!wallBusy && wallReady) firstFrame(); }, { once: true });
    wallBusy = false;
    buttons();
  }
});
