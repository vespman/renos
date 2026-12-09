const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracker = require("../wall-tracker.js");

function frame(dx = 0, dy = 0, blank = false) {
  const width = 80, height = 80;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = x - dx, sy = y - dy;
      const value = !blank && sx >= 15 && sx < 65 && sy >= 15 && sy < 65
        ? ((sx * 37 + sy * 71 + sx * sy * 13) % 256) : 128;
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}
const wall = [{ x: 10, y: 10 }, { x: 70, y: 10 }, { x: 70, y: 70 }, { x: 10, y: 70 }];

test("tracks a distinctive wall patch moving in the frame", () => {
  const state = tracker.create(frame(), wall);
  assert.ok(state);
  assert.deepEqual(tracker.update(state, frame(3, -2)), { x: 3, y: -2 });
  assert.deepEqual(tracker.update(state, frame(6, -1)), { x: 6, y: -1 });
});

test("tracks through a uniform lighting shift", () => {
  const original = frame();
  const state = tracker.create(original, wall);
  const shifted = frame(3, -2);
  for (let i = 0; i < shifted.data.length; i += 4) {
    shifted.data[i] = Math.min(255, shifted.data[i] + 30);
    shifted.data[i + 1] = Math.min(255, shifted.data[i + 1] + 30);
    shifted.data[i + 2] = Math.min(255, shifted.data[i + 2] + 30);
  }
  assert.deepEqual(tracker.update(state, shifted), { x: 3, y: -2 });
});

test("tracks when a small foreground occlusion covers the patch", () => {
  const state = tracker.create(frame(), wall);
  const occluded = frame(3, -2);
  for (let y = state.y - 2 - 1; y <= state.y - 2 + 1; y++) {
    for (let x = state.x + 3 - 1; x <= state.x + 3 + 1; x++) {
      const index = (y * occluded.width + x) * 4;
      occluded.data[index] = occluded.data[index + 1] = occluded.data[index + 2] = 0;
    }
  }
  assert.deepEqual(tracker.update(state, occluded), { x: 3, y: -2 });
});

test("rejects textureless walls and lost patches", () => {
  assert.equal(tracker.create(frame(0, 0, true), wall), null);
  const state = tracker.create(frame(), wall);
  assert.equal(tracker.update(state, frame(0, 0, true)), null);
});

test("rejects ambiguous repeated texture", () => {
  const image = frame();
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const i = (y * image.width + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = (x % 2 === y % 2) ? 255 : 0;
    }
  }
  const state = tracker.create(image, wall);
  assert.ok(state);
  assert.equal(tracker.update(state, image), null);
});
