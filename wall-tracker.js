"use strict";

// Experimental translation-only template tracker; coordinates are in image pixels.
const WallTracker = (() => {
  const radius = 4;
  const search = 12;

  function inside(x, y, polygon) {
    let result = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i], b = polygon[j];
      if ((a.y > y) !== (b.y > y) &&
          x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) result = !result;
    }
    return result;
  }

  function gray(image) {
    const values = new Uint8Array(image.width * image.height);
    for (let i = 0; i < values.length; i++) {
      values[i] = (image.data[i * 4] * 77 + image.data[i * 4 + 1] * 150 + image.data[i * 4 + 2] * 29) >> 8;
    }
    return values;
  }

  function patch(values, width, x, y) {
    const result = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) result.push(values[(y + dy) * width + x + dx]);
    }
    return result;
  }

  function create(image, polygon) {
    const { width, height } = image;
    const values = gray(image);
    let best = null, bestVariance = 225;
    for (let y = radius + 1; y < height - radius - 1; y += 3) {
      for (let x = radius + 1; x < width - radius - 1; x += 3) {
        if (!inside(x - radius, y - radius, polygon) || !inside(x + radius, y + radius, polygon) ||
            !inside(x + radius, y - radius, polygon) || !inside(x - radius, y + radius, polygon)) continue;
        const pixels = patch(values, width, x, y);
        const mean = pixels.reduce((sum, value) => sum + value, 0) / pixels.length;
        const variance = pixels.reduce((sum, value) => sum + (value - mean) ** 2, 0) / pixels.length;
        if (variance > bestVariance) {
          bestVariance = variance;
          best = { x, y, template: pixels, templateMean: mean };
        }
      }
    }
    return best && { ...best, originX: best.x, originY: best.y, width, height };
  }

  function update(tracker, image) {
    if (image.width !== tracker.width || image.height !== tracker.height) return null;
    const values = gray(image);
    let best = Infinity, second = Infinity, match = null;
    const candidates = [];
    for (let y = Math.max(radius, tracker.y - search); y <= Math.min(image.height - radius - 1, tracker.y + search); y++) {
      for (let x = Math.max(radius, tracker.x - search); x <= Math.min(image.width - radius - 1, tracker.x + search); x++) {
        const pixels = [];
        let candidateMean = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const value = values[(y + dy) * image.width + x + dx];
            pixels.push(value);
            candidateMean += value;
          }
        }
        candidateMean /= pixels.length;
        const templateMean = tracker.templateMean ?? tracker.template.reduce((sum, value) => sum + value, 0) / tracker.template.length;
        const errors = [];
        for (let n = 0; n < pixels.length; n++) {
          errors.push(((pixels[n] - candidateMean) - (tracker.template[n] - templateMean)) ** 2);
        }
        errors.sort((a, b) => a - b);
        const kept = errors.slice(0, Math.ceil(errors.length * 0.8));
        const error = kept.reduce((sum, value) => sum + value, 0) / kept.length;
        candidates.push({ x, y, error });
        if (error < best) { best = error; match = { x, y }; }
      }
    }
    for (const candidate of candidates) {
      if (Math.abs(candidate.x - match.x) > 2 || Math.abs(candidate.y - match.y) > 2) {
        second = Math.min(second, candidate.error);
      }
    }
    if (best > 900 || second < best * 1.3 + 25) return null;
    tracker.x = match.x;
    tracker.y = match.y;
    return { x: match.x - tracker.originX, y: match.y - tracker.originY };
  }
  return { create, update };
})();

if (typeof module !== "undefined") module.exports = WallTracker;
