const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULTS, TRAJECTORIES, interpolate } = require("../tools/kitchen-video.js");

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
