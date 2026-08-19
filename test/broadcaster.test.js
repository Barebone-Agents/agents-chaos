'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Broadcaster } = require('../src/broadcaster');
const { StateStore } = require('../src/state');

function fakeResponse() {
  return { chunks: [], write(chunk) { this.chunks.push(chunk); } };
}

test('constructor throws when stateStore is missing', () => {
  assert.throws(() => new Broadcaster(), /requires a StateStore/);
});

test('addClient immediately writes a snapshot message', () => {
  const store = new StateStore({ sweepIntervalMs: 1000 });
  try {
    store.upsertGauge({ session_id: 'a', used_tokens: 10, max_tokens: 100 });
    const broadcaster = new Broadcaster(store);
    const client = fakeResponse();
    broadcaster.addClient(client);

    assert.equal(client.chunks.length, 1);
    const msg = JSON.parse(client.chunks[0].replace('data: ', '').trim());
    assert.equal(msg.type, 'snapshot');
    assert.equal(msg.sessions.length, 1);
    // cached_tokens is omitted here (not sent to upsertGauge above), and
    // JSON.stringify drops undefined properties entirely, so it must be
    // absent from the parsed object rather than present-as-undefined.
    assert.deepEqual(msg.sessions[0], { session_id: 'a', used_tokens: 10, max_tokens: 100 });
    assert.ok(!('cached_tokens' in msg.sessions[0]));
  } finally {
    store.stop();
  }
});

test('broadcasts an event to all connected clients', () => {
  const store = new StateStore({ sweepIntervalMs: 1000 });
  try {
    const broadcaster = new Broadcaster(store);
    const clientA = fakeResponse();
    const clientB = fakeResponse();
    broadcaster.addClient(clientA);
    broadcaster.addClient(clientB);

    broadcaster.broadcast({ type: 'text', content: 'hello', timestamp: 1 });

    assert.equal(clientA.chunks.length, 2); // snapshot + broadcast
    assert.equal(clientB.chunks.length, 2);
    assert.equal(clientA.chunks[1], 'data: {"type":"text","content":"hello","timestamp":1}\n\n');
  } finally {
    store.stop();
  }
});

test('does not send to a removed client', () => {
  const store = new StateStore({ sweepIntervalMs: 1000 });
  try {
    const broadcaster = new Broadcaster(store);
    const clientA = fakeResponse();
    broadcaster.addClient(clientA);
    broadcaster.removeClient(clientA);

    broadcaster.broadcast({ type: 'text', content: 'hello', timestamp: 1 });

    assert.equal(clientA.chunks.length, 1); // only the initial snapshot
  } finally {
    store.stop();
  }
});

test('clientCount reflects current connections', () => {
  const store = new StateStore({ sweepIntervalMs: 1000 });
  try {
    const broadcaster = new Broadcaster(store);
    assert.equal(broadcaster.clientCount, 0);
    const clientA = fakeResponse();
    broadcaster.addClient(clientA);
    assert.equal(broadcaster.clientCount, 1);
    broadcaster.removeClient(clientA);
    assert.equal(broadcaster.clientCount, 0);
  } finally {
    store.stop();
  }
});

test('a client whose write throws does not block delivery to other clients', () => {
  const store = new StateStore({ sweepIntervalMs: 1000 });
  try {
    const broadcaster = new Broadcaster(store);
    const brokenClient = { write() { throw new Error('socket reset'); } };
    const healthyClient = fakeResponse();

    // addClient's own snapshot write is wrapped defensively too (Step 3
    // below), so a client whose write always throws still gets added
    // without addClient itself throwing.
    assert.doesNotThrow(() => broadcaster.addClient(brokenClient));
    broadcaster.addClient(healthyClient);

    assert.doesNotThrow(() => {
      broadcaster.broadcast({ type: 'text', content: 'hello', timestamp: 1 });
    });

    assert.equal(healthyClient.chunks.length, 2); // snapshot + broadcast
  } finally {
    store.stop();
  }
});
