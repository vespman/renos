"use strict";

const DEFAULTS = {
  featureCount: 32,
  featureRadius: 4,
  searchRadius: 18,
  minFeatureDistance: 12,
  matchThreshold: 900,
  inlierDistance: 4
};

function grayscale(image) {
  const values = new Uint8Array(image.width * image.height);
  for (let i = 0; i < values.length; i++) {
    values[i] = (image.data[i * 4] * 77 + image.data[i * 4 + 1] * 150 + image.data[i * 4 + 2] * 29) >> 8;
  }
  return values;
}

function patch(values, width, x, y, radius) {
  const result = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) result.push(values[(y + dy) * width + x + dx]);
  }
  return result;
}

function variance(values) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    mean,
    value: values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
  };
}

function detectFeatures(image, region, options) {
  const values = grayscale(image);
  const radius = options.featureRadius;
  const candidates = [];
  const bounds = {
    left: Math.max(radius + 1, Math.ceil(region.left)),
    top: Math.max(radius + 1, Math.ceil(region.top)),
    right: Math.min(image.width - radius - 2, Math.floor(region.right)),
    bottom: Math.min(image.height - radius - 2, Math.floor(region.bottom))
  };
  for (let y = bounds.top; y <= bounds.bottom; y += 3) {
    for (let x = bounds.left; x <= bounds.right; x += 3) {
      const sample = patch(values, image.width, x, y, radius);
      const stats = variance(sample);
      candidates.push({ x, y, score: stats.value, template: sample, templateMean: stats.mean });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const selected = [];
  for (const candidate of candidates) {
    if (candidate.score < 80) break;
    if (selected.every((feature) => Math.hypot(feature.x - candidate.x, feature.y - candidate.y) >= options.minFeatureDistance)) {
      selected.push(candidate);
      if (selected.length >= options.featureCount) break;
    }
  }
  return selected;
}

function matchFeature(feature, values, image, options) {
  const radius = options.featureRadius;
  const left = Math.max(radius, Math.round(feature.x - options.searchRadius));
  const right = Math.min(image.width - radius - 1, Math.round(feature.x + options.searchRadius));
  const top = Math.max(radius, Math.round(feature.y - options.searchRadius));
  const bottom = Math.min(image.height - radius - 1, Math.round(feature.y + options.searchRadius));
  let best = null;
  let second = Infinity;
  const templateMean = feature.templateMean;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const sample = patch(values, image.width, x, y, radius);
      const sampleMean = sample.reduce((sum, value) => sum + value, 0) / sample.length;
      let error = 0;
      for (let i = 0; i < sample.length; i++) {
        error += ((sample[i] - sampleMean) - (feature.template[i] - templateMean)) ** 2;
      }
      error /= sample.length;
      if (!best || error < best.error) {
        second = best ? best.error : second;
        best = { x, y, error };
      } else if (error < second) {
        second = error;
      }
    }
  }
  if (!best || best.error > options.matchThreshold || second < best.error * 1.15 + 10) return null;
  return { source: { x: feature.x, y: feature.y }, target: { x: best.x, y: best.y }, error: best.error };
}

function similarity(matches, inlierDistance) {
  if (matches.length < 2) return null;
  const sourceCenter = matches.reduce((sum, match) => ({
    x: sum.x + match.source.x / matches.length,
    y: sum.y + match.source.y / matches.length
  }), { x: 0, y: 0 });
  const targetCenter = matches.reduce((sum, match) => ({
    x: sum.x + match.target.x / matches.length,
    y: sum.y + match.target.y / matches.length
  }), { x: 0, y: 0 });
  let dot = 0, cross = 0, sourceEnergy = 0;
  for (const match of matches) {
    const sx = match.source.x - sourceCenter.x;
    const sy = match.source.y - sourceCenter.y;
    const tx = match.target.x - targetCenter.x;
    const ty = match.target.y - targetCenter.y;
    dot += sx * tx + sy * ty;
    cross += sx * ty - sy * tx;
    sourceEnergy += sx * sx + sy * sy;
  }
  if (!sourceEnergy) return null;
  const angle = Math.atan2(cross, dot);
  const scale = Math.hypot(dot, cross) / sourceEnergy;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const tx = targetCenter.x - scale * (cosine * sourceCenter.x - sine * sourceCenter.y);
  const ty = targetCenter.y - scale * (sine * sourceCenter.x + cosine * sourceCenter.y);
  const inliers = matches.filter((match) => {
    const x = scale * (cosine * match.source.x - sine * match.source.y) + tx;
    const y = scale * (sine * match.source.x + cosine * match.source.y) + ty;
    return Math.hypot(x - match.target.x, y - match.target.y) <= inlierDistance;
  });
  return {
    matrix: [scale * cosine, scale * -sine, scale * sine, scale * cosine, tx, ty],
    translation: { x: tx, y: ty },
    rotation: angle,
    scale,
    inliers,
    matches
  };
}

function create(image, region, options = {}) {
  const config = { ...DEFAULTS, ...options };
  const features = detectFeatures(image, region, config);
  if (features.length < 3) return null;
  return { width: image.width, height: image.height, features, options: config };
}

function update(state, image) {
  if (image.width !== state.width || image.height !== state.height) return null;
  const values = grayscale(image);
  const matches = state.features
    .map((feature) => matchFeature(feature, values, image, state.options))
    .filter(Boolean);
  const pose = similarity(matches, state.options.inlierDistance);
  if (!pose || pose.inliers.length < 3) return null;
  return {
    ...pose,
    inlierRatio: pose.inliers.length / pose.matches.length
  };
}

const api = { create, update };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else globalThis.SlamAR = api;
