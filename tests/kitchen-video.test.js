const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULTS, TRAJECTORIES, interpolate, renderCameraFrame, scaleFrame } = require("../tools/kitchen-video.js");
const { sceneAt } = require("../tools/kitchen-training.js");

test("defines person-height five-second multi-angle kitchen trajectories", () => {
  assert.equal(DEFAULTS.fps * DEFAULTS.durationSeconds, 50);
  assert.equal(TRAJECTORIES.length, 3);
  for (const trajectory of TRAJECTORIES) {
    const start = interpolate(trajectory.start, trajectory.end, 0);
    const middle = interpolate(trajectory.start, trajectory.end, 0.5);
    const end = interpolate(trajectory.start, trajectory.end, 1);
    assert.ok(start.heightMeters >= 1 && start.heightMeters <= 2);
    assert.ok(middle.heightMeters >= 1 && middle.heightMeters <= 2);
    assert.ok(end.heightMeters >= 1 && end.heightMeters <= 2);
    assert.notEqual(start.yaw, end.yaw);
  }
});

test("keeps the kitchen in view while the camera moves", () => {
  const room = scaleFrame(sceneAt(320, 240, 0, 0), 1.5);
  const first = renderCameraFrame(room, interpolate(TRAJECTORIES[0].start, TRAJECTORIES[0].end, 0), 320, 240);
  const last = renderCameraFrame(room, interpolate(TRAJECTORIES[0].start, TRAJECTORIES[0].end, 1), 320, 240);
  assert.equal(first.data.length, 320 * 240 * 4);
  assert.equal(last.data.length, first.data.length);
  assert.notDeepEqual(first.data, last.data);
});
