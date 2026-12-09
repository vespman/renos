const { test } = require("node:test");
const assert = require("node:assert/strict");
const wireframe = require("../wireframe-pointcloud.js");

test("creates a calibrated window wireframe point cloud", () => {
  const cloud = wireframe.createWindow(1.2, 1);
  assert.equal(cloud.schemaVersion, 1);
  assert.equal(cloud.points.length, 5);
  assert.equal(cloud.edges.length, 6);
  assert.equal(cloud.surfaces[0].widthMeters, 1.2);
  assert.equal(cloud.surfaces[0].heightMeters, 1);
  assert.equal(wireframe.validate(cloud), true);
});

test("records pose observations for ML alignment", () => {
  const cloud = wireframe.createWindow(1.2, 1);
  wireframe.addObservation(cloud, { timeMs: 16.4, inliers: 8, matrix: [1, 0, 0, 1, 3, 2] });
  assert.deepEqual(cloud.observations[0], {
    timeMs: 16,
    inliers: 8,
    matrix: [1, 0, 0, 1, 3, 2]
  });
});
