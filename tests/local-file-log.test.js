const { test } = require("node:test");
const assert = require("node:assert/strict");
const { LocalFileLog } = require("../local-file-log.js");

test("records local-only coaching metadata as JSONL", () => {
  const log = new LocalFileLog({ sessionId: "test-session", scope: "coaching" });
  log.append("wireframe_created", { points: 5, units: "meters" });
  const lines = log.toJSONL().trim().split("\n").map(JSON.parse);
  assert.equal(lines[0].type, "session_started");
  assert.equal(lines[1].type, "wireframe_created");
  assert.equal(lines[1].payload.units, "meters");
  assert.equal(lines.every((line) => line.sessionId === "test-session"), true);
});
