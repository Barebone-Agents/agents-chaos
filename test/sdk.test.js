'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { send, createClient, sendGauge } = require('../sdk');
const { collectMessages } = require('./helpers');

function startTestServer() {
  const server = createServer();
  return new Promise((resolve) => {
    server.listen(0, () => resolve(server));
  });
}

test('send() posts a valid event and resolves', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const result = await send({ type: 'text', content: 'hi' }, { url: `http://localhost:${port}` });
    assert.equal(result.status, 'broadcast');
  } finally {
    server.close();
  }
});

test('send() rejects with the server reason when the event is invalid', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    await assert.rejects(
      () => send({ type: 'not-real' }, { url: `http://localhost:${port}` }),
      /type must be one of/
    );
  } finally {
    server.close();
  }
});

test('createClient().sendGauge() posts a gauge event and resolves', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const client = createClient();
    const result = await client.sendGauge(
      { used_tokens: 10, max_tokens: 100 },
      { url: `http://localhost:${port}` }
    );
    assert.equal(result.status, 'broadcast');
  } finally {
    server.close();
  }
});

test('createClient().sendGauge() rejects with the server reason when the event is invalid', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const client = createClient();
    await assert.rejects(
      () => client.sendGauge({ used_tokens: 200, max_tokens: 100 }, { url: `http://localhost:${port}` }),
      /cannot exceed max_tokens/
    );
  } finally {
    server.close();
  }
});

test('sendGauge() fires an evict event before the gauge event when used_tokens drops', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const url = `http://localhost:${port}`;
    const client = createClient();

    const controller = new AbortController();
    const streamRes = await fetch(`${url}/stream`, { signal: controller.signal });
    const messagesPromise = collectMessages(streamRes, 3); // snapshot, then gauge(100), then evict(80)

    await client.sendGauge({ used_tokens: 100, max_tokens: 1000 }, { url });
    await client.sendGauge({ used_tokens: 20, max_tokens: 1000 }, { url }); // drop -> evict then gauge

    const messages = await messagesPromise;
    assert.equal(messages[0].type, 'snapshot');
    assert.equal(messages[1].type, 'gauge');
    assert.equal(messages[1].used_tokens, 100);
    assert.equal(messages[2].type, 'evict');
    assert.equal(messages[2].dropped_tokens, 80);

    controller.abort();
  } finally {
    server.close();
  }
});

test('createClient() returns independent sessions that do not cross-contaminate evict detection', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const url = `http://localhost:${port}`;
    const clientA = createClient();
    const clientB = createClient();

    assert.notEqual(clientA.session_id, clientB.session_id);

    await clientA.sendGauge({ used_tokens: 100, max_tokens: 1000 }, { url });
    // clientB's first-ever call has a "low" used_tokens, but it has no prior
    // reading, so it must NOT be treated as an eviction.
    const result = await clientB.sendGauge({ used_tokens: 5, max_tokens: 1000 }, { url });
    assert.equal(result.status, 'broadcast');
  } finally {
    server.close();
  }
});

test('the default sendGauge export is a ready-to-use singleton client', () => {
  assert.equal(typeof sendGauge, 'function');
});
