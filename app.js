"use strict";

const $ = (id) => document.getElementById(id);
const video = $("camera");
const canvas = $("preview");
const context = canvas.getContext("2d");
const status = $("status");
const startButton = $("start-camera");
const stopButton = $("stop-camera");
const recordButton = $("record");
const fillButton = $("fill-surface");
const clearButton = $("clear-surface");
const controls = ["brightness", "saturation", "paint", "opacity"];
let stream = null;
let animation = null;
let points = [];
let filled = false;
let recorder = null;
let chunks = [];
let events = [];
let recordingStarted = 0;
let recordingCanvasStream = null;
let starting = false;

function settings() {
  return {
    brightness: Number($("brightness").value),
    saturation: Number($("saturation").value),
    paint: $("paint").value,
    opacity: Number($("opacity").value),
    surface: { points: points.map((point) => ({ ...point })), filled }
  };
}

function logEdit() {
  if (recorder && recorder.state === "recording") {
    events.push({ timeMs: Math.round(performance.now() - recordingStarted), settings: settings() });
  }
}

function updateSurfaceButtons() {
  fillButton.disabled = !stream || points.length < 3 || filled;
  clearButton.disabled = !points.length;
}

function draw() {
  if (!stream) return;
  if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    context.filter = `brightness(${$("brightness").value}%) saturate(${$("saturation").value}%)`;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    context.filter = "none";
    if (points.length) {
      context.beginPath();
      points.forEach((point, index) => {
        const x = point.x * canvas.width;
        const y = point.y * canvas.height;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      if (filled) {
        context.closePath();
        context.globalAlpha = Number($("opacity").value) / 100;
        context.fillStyle = $("paint").value;
        context.fill();
        context.globalAlpha = 1;
      } else {
        context.strokeStyle = "#ffffff";
        context.lineWidth = Math.max(2, canvas.width / 400);
        context.stroke();
        points.forEach((point) => {
          context.beginPath();
          context.arc(point.x * canvas.width, point.y * canvas.height, Math.max(4, canvas.width / 160), 0, Math.PI * 2);
          context.fillStyle = "#ffffff";
          context.fill();
        });
      }
    }
  }
  animation = requestAnimationFrame(draw);
}

startButton.addEventListener("click", async () => {
  if (starting || stream) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    status.textContent = "Camera access is unavailable. Use HTTPS or localhost in a supported browser.";
    return;
  }
  starting = true;
  startButton.disabled = true;
  let newStream;
  try {
    newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    video.srcObject = newStream;
    await video.play();
    stream = newStream;
    stream.getVideoTracks().forEach((track) => track.addEventListener("ended", stopCamera));
    $("empty-state").hidden = true;
    canvas.hidden = false;
    $("viewfinder-bottom").hidden = false;
    stopButton.disabled = false;
    const recordingUnsupported = typeof MediaRecorder === "undefined" || !canvas.captureStream;
    recordButton.disabled = recordingUnsupported || !!recorder;
    status.textContent = recordingUnsupported
      ? "Camera is on. Video recording is not supported in this browser."
      : "Camera is on. Tap the preview to mark a surface.";
    draw();
  } catch (error) {
    if (newStream) newStream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    status.textContent = "Could not start the camera. Check camera permissions and try again.";
  } finally {
    starting = false;
    startButton.disabled = false;
  }
});

function stopCamera() {
  if (recorder && recorder.state === "recording") recorder.stop();
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
  cancelAnimationFrame(animation);
  points = [];
  filled = false;
  canvas.hidden = true;
  $("empty-state").hidden = false;
  $("viewfinder-bottom").hidden = true;
  stopButton.disabled = true;
  recordButton.disabled = true;
  updateSurfaceButtons();
  status.textContent = "Camera is off. Your preview was not uploaded or saved automatically.";
}
stopButton.addEventListener("click", stopCamera);

canvas.addEventListener("click", (event) => {
  if (!stream || filled) return;
  const rect = canvas.getBoundingClientRect();
  points.push({ x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height });
  updateSurfaceButtons();
  logEdit();
});
fillButton.addEventListener("click", () => {
  if (points.length < 3) return;
  filled = true;
  updateSurfaceButtons();
  logEdit();
});
clearButton.addEventListener("click", () => {
  points = [];
  filled = false;
  updateSurfaceButtons();
  logEdit();
});
controls.forEach((id) => $(id).addEventListener("input", () => {
  if (id !== "paint") $(`${id}-value`).textContent = `${$(id).value}%`;
  logEdit();
}));

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

recordButton.addEventListener("click", () => {
  if (recorder && recorder.state === "recording") {
    recorder.stop();
    recordButton.disabled = true;
    return;
  }
  if (!stream || recorder) return;
  try {
    recordingCanvasStream = canvas.captureStream(30);
    recorder = new MediaRecorder(recordingCanvasStream);
    chunks = [];
    events = [];
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size) chunks.push(event.data);
    });
    recorder.addEventListener("error", () => {
      chunks = [];
      status.textContent = "Recording failed. Try again in a supported browser.";
    });
    recorder.addEventListener("stop", () => {
      const mimeType = recorder.mimeType || "video/webm";
      if (chunks.length) {
        const extension = mimeType.includes("mp4") ? "mp4" : "webm";
        const name = `renos-tour-${new Date().toISOString().replace(/[:.]/g, "-")}`;
        download(new Blob(chunks, { type: mimeType }), `${name}.${extension}`);
        download(new Blob([JSON.stringify({ version: 1, video: `${name}.${extension}`, edits: events }, null, 2)], { type: "application/json" }), `${name}.json`);
        status.textContent = "Recording finished. Your browser will download the video and edit metadata separately; allow multiple downloads if prompted.";
      }
      recordingCanvasStream.getTracks().forEach((track) => track.stop());
      recorder = null;
      recordButton.textContent = "Start recording";
      recordButton.disabled = !stream;
    }, { once: true });
    recorder.start();
    recordingStarted = performance.now();
    logEdit();
    recordButton.textContent = "Stop & save";
    status.textContent = "Recording on this device. Stop to download your video and metadata.";
  } catch (error) {
    if (recordingCanvasStream) recordingCanvasStream.getTracks().forEach((track) => track.stop());
    recorder = null;
    status.textContent = "Could not start recording in this browser.";
  }
});

$("interest").addEventListener("change", (event) => {
  document.querySelectorAll("[data-room]").forEach((card) => {
    card.hidden = event.target.value !== "all" && card.dataset.room !== event.target.value;
  });
});
