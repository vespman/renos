const { test } = require("node:test");
const assert = require("node:assert/strict");
const slam = require("../slam-ar.js");

function frame(dx = 0, dy = 0, brightness = 0) {
  const width = 120, height = 100;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = x - dx, sy = y - dy;
      const inside = sx >= 15 && sx < 105 && sy >= 15 && sy < 85;
      const value = inside
        ? Math.max(0, Math.min(255, ((sx * 37 + sy * 71 + sx * sy * 13) % 256) + brightness))
        : 32;
      const index = (y * width + x) * 4;
      data[index] = data[index + 1] = data[index + 2] = value;
      data[index + 3] = 255;
    }
  }
  return { width, height, data };
}

test("estimates multi-feature translation through a lighting shift", () => {
  const state = slam.create(frame(), { left: 15, top: 15, right: 105, bottom: 85 });
  assert.ok(state);
  assert.ok(state.features.length >= 3);
  const pose = slam.update(state, frame(5, -3, 25));
  assert.ok(pose);
  assert.ok(pose.inliers.length >= 3);
  assert.ok(pose.inlierRatio > 0.5);
  assert.ok(Math.abs(pose.translation.x - 5) < 1);
  assert.ok(Math.abs(pose.translation.y + 3) < 1);
});

test("rejects a textureless observation", () => {
  const state = slam.create(frame(), { left: 15, top: 15, right: 105, bottom: 85 });
  const blank = frame();
  blank.data.fill(32);
  assert.equal(slam.update(state, blank), null);
});
