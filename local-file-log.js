"use strict";

class LocalFileLog {
  constructor(options = {}) {
    this.sessionId = options.sessionId || `session-${Date.now()}`;
    this.storageKey = options.storageKey || "renos.training.coaching.logs";
    this.records = [];
    if (typeof localStorage !== "undefined") {
      try {
        const saved = JSON.parse(localStorage.getItem(this.storageKey) || "[]");
        if (Array.isArray(saved)) this.records = saved;
      } catch {
        this.records = [];
      }
    }
    this.append("session_started", { scope: options.scope || "training-coaching" });
  }

  append(type, payload = {}) {
    const record = {
      sessionId: this.sessionId,
      time: new Date().toISOString(),
      type,
      payload
    };
    this.records.push(record);
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(this.storageKey, JSON.stringify(this.records));
    }
    return record;
  }

  toJSONL() {
    return `${this.records.map((record) => JSON.stringify(record)).join("\n")}\n`;
  }

  download(filename = `renos-training-${this.sessionId}.jsonl`) {
    if (typeof document === "undefined") throw new Error("File download requires a browser.");
    const url = URL.createObjectURL(new Blob([this.toJSONL()], { type: "application/x-ndjson" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    return filename;
  }
}

const api = { LocalFileLog };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else globalThis.LocalFileLog = api;
