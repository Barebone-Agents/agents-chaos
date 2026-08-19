'use strict';

const EventEmitter = require('node:events');

const DEFAULT_IDLE_TIMEOUT_MS = 30000;
const DEFAULT_SWEEP_INTERVAL_MS = 5000;

class StateStore extends EventEmitter {
  constructor({ idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS, sweepIntervalMs = DEFAULT_SWEEP_INTERVAL_MS } = {}) {
    super();
    this.sessions = new Map();
    this.idleTimeoutMs = idleTimeoutMs;
    this.sweepTimer = setInterval(() => this.sweep(), sweepIntervalMs);
    this.sweepTimer.unref();
  }

  upsertGauge(event) {
    this.sessions.set(event.session_id, {
      used_tokens: event.used_tokens,
      max_tokens: event.max_tokens,
      cached_tokens: event.cached_tokens,
      lastSeen: Date.now(),
    });
  }

  touch(session_id) {
    const session = this.sessions.get(session_id);
    if (session) session.lastSeen = Date.now();
  }

  snapshot() {
    return [...this.sessions.entries()].map(([session_id, s]) => ({
      session_id,
      used_tokens: s.used_tokens,
      max_tokens: s.max_tokens,
      cached_tokens: s.cached_tokens,
    }));
  }

  sweep() {
    const now = Date.now();
    for (const [session_id, s] of this.sessions) {
      if (now - s.lastSeen > this.idleTimeoutMs) {
        this.sessions.delete(session_id);
        this.emit('remove', session_id);
      }
    }
  }

  stop() {
    clearInterval(this.sweepTimer);
  }
}

module.exports = { StateStore };
