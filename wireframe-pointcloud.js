"use strict";

function createWindow(widthMeters, heightMeters) {
  if (!(widthMeters > 0) || !(heightMeters > 0)) throw new Error("Window dimensions must be positive.");
  return {
    schemaVersion: 1,
    type: "wireframe-point-cloud",
    units: "meters",
    coordinateSystem: "surface-local-right-up",
    source: "javascript-slam-ar-demo",
    points: [
      { id: "window.tl", x: 0, y: heightMeters, z: 0 },
      { id: "window.tr", x: widthMeters, y: heightMeters, z: 0 },
      { id: "window.br", x: widthMeters, y: 0, z: 0 },
      { id: "window.bl", x: 0, y: 0, z: 0 },
      { id: "window.center", x: widthMeters / 2, y: heightMeters / 2, z: 0 }
    ],
    edges: [
      ["window.tl", "window.tr"],
      ["window.tr", "window.br"],
      ["window.br", "window.bl"],
      ["window.bl", "window.tl"],
      ["window.tl", "window.br"],
      ["window.tr", "window.bl"]
    ],
    surfaces: [{
      id: "window",
      type: "window",
      pointIds: ["window.tl", "window.tr", "window.br", "window.bl"],
      widthMeters,
      heightMeters
    }],
    observations: []
  };
}

function addObservation(pointCloud, observation) {
  if (!pointCloud || pointCloud.type !== "wireframe-point-cloud") throw new Error("Invalid wireframe point cloud.");
  pointCloud.observations.push({
    timeMs: Math.max(0, Math.round(observation.timeMs)),
    inliers: Math.max(0, Math.round(observation.inliers)),
    matrix: observation.matrix.map((value) => Number(value))
  });
  return pointCloud;
}

function validate(pointCloud) {
  if (!pointCloud || pointCloud.schemaVersion !== 1 || pointCloud.type !== "wireframe-point-cloud" ||
      pointCloud.units !== "meters" || !Array.isArray(pointCloud.points) ||
      !Array.isArray(pointCloud.edges) || !Array.isArray(pointCloud.surfaces)) return false;
  return pointCloud.points.every((point) =>
    typeof point.id === "string" && [point.x, point.y, point.z].every(Number.isFinite));
}

const api = { addObservation, createWindow, validate };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else globalThis.WireframePointCloud = api;
