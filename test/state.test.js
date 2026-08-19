'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { StateStore } = require('../src/state');

test('upsertGauge stores a new session, reflected in snapshot()', () => {
  const store = new StateStore({ sweepIntervalMs: 1000 });
  try {
    store.upsertGauge({ session_id: 'a', used_tokens: 10, max_tokens: 100, cached_tokens: 4 });
    const snap = store.snapshot();
    assert.equal(snap.length, 1);
    assert.deepEqual(snap[0], { session_id: 'a', used_tokens: 10, max_tokens: 100, cached_tokens: 4 });
  } finally {
    store.stop();
  }
});

test('upsertGauge updates an existing session in place', () => {
  const store = new StateStore({ sweepIntervalMs: 1000 });
  try {
    store.upsertGauge({ session_id: 'a', used_tokens: 10, max_tokens: 100 });
    store.upsertGauge({ session_id: 'a', used_tokens: 50, max_tokens: 100 });
    const snap = store.snapshot();
    assert.equal(snap.length, 1);
    assert.equal(snap[0].used_tokens, 50);
  } finally {
    store.stop();
  }
});

test('sweep removes a session idle past idleTimeoutMs and emits remove', async () => {
  const store = new StateStore({ idleTimeoutMs: 50, sweepIntervalMs: 10 });
  try {
    let removed = null;
    store.once('remove', (id) => { removed = id; });
    store.upsertGauge({ session_id: 'a', used_tokens: 10, max_tokens: 100 });
    // Wait via our own ref'd timer, which keeps the event loop alive long
    // enough for the store's own unref'd sweep timer to fire on schedule —
    // without relying on that timer itself to keep the process alive
    // (it's unref'd on purpose, matching production behavior).
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(removed, 'a');
    assert.equal(store.snapshot().length, 0);
  } finally {
    store.stop();
  }
});

test('sweep removes only the idle session, leaving a fresh one intact', async () => {
  const store = new StateStore({ idleTimeoutMs: 100, sweepIntervalMs: 10 });
  try {
    const removed = [];
    store.on('remove', (id) => removed.push(id));
    store.upsertGauge({ session_id: 'stale', used_tokens: 10, max_tokens: 100 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    store.upsertGauge({ session_id: 'fresh', used_tokens: 20, max_tokens: 100 }); // upserted later, still young when sweep fires
    await new Promise((resolve) => setTimeout(resolve, 70));
    assert.deepEqual(removed, ['stale']);
    const snap = store.snapshot();
    assert.equal(snap.length, 1);
    assert.equal(snap[0].session_id, 'fresh');
  } finally {
    store.stop();
  }
});

test('touch refreshes lastSeen so a session survives a sweep it would otherwise miss', async () => {
  const store = new StateStore({ idleTimeoutMs: 80, sweepIntervalMs: 10 });
  try {
    store.upsertGauge({ session_id: 'a', used_tokens: 10, max_tokens: 100 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    store.touch('a');
    await new Promise((resolve) => setTimeout(resolve, 50));
    // 100ms have passed since upsertGauge, but only 50ms since touch — still alive
    assert.equal(store.snapshot().length, 1);
  } finally {
    store.stop();
  }
});
