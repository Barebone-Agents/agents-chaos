'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Broadcaster } = require('../src/broadcaster');

function fakeResponse() {
  return { chunks: [], write(chunk) { this.chunks.push(chunk); } };
}

test('broadcasts an event to all connected clients', () => {
  const broadcaster = new Broadcaster();
  const clientA = fakeResponse();
  const clientB = fakeResponse();
  broadcaster.addClient(clientA);
  broadcaster.addClient(clientB);

  broadcaster.broadcast({ type: 'text', content: 'hello', timestamp: 1 });

  assert.equal(clientA.chunks.length, 1);
  assert.equal(clientB.chunks.length, 1);
  assert.equal(clientA.chunks[0], 'data: {"type":"text","content":"hello","timestamp":1}\n\n');
});

test('does not send to a removed client', () => {
  const broadcaster = new Broadcaster();
  const clientA = fakeResponse();
  broadcaster.addClient(clientA);
  broadcaster.removeClient(clientA);

  broadcaster.broadcast({ type: 'text', content: 'hello', timestamp: 1 });

  assert.equal(clientA.chunks.length, 0);
});

test('clientCount reflects current connections', () => {
  const broadcaster = new Broadcaster();
  assert.equal(broadcaster.clientCount, 0);
  const clientA = fakeResponse();
  broadcaster.addClient(clientA);
  assert.equal(broadcaster.clientCount, 1);
  broadcaster.removeClient(clientA);
  assert.equal(broadcaster.clientCount, 0);
});

test('a client whose write throws does not block delivery to other clients', () => {
  const broadcaster = new Broadcaster();
  const brokenClient = { write() { throw new Error('socket reset'); } };
  const healthyClient = fakeResponse();
  broadcaster.addClient(brokenClient);
  broadcaster.addClient(healthyClient);

  assert.doesNotThrow(() => {
    broadcaster.broadcast({ type: 'text', content: 'hello', timestamp: 1 });
  });

  assert.equal(healthyClient.chunks.length, 1);
});
