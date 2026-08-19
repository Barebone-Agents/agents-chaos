'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createServer } = require('../src/server');
const { collectMessages } = require('./helpers');

function startTestServer(options) {
  const server = createServer(options);
  return new Promise((resolve) => {
    server.listen(0, () => resolve(server));
  });
}

function post(server, body) {
  const { port } = server.address();
  return fetch(`http://localhost:${port}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('POST /events accepts a valid event and returns 202', async () => {
  const server = await startTestServer();
  try {
    const res = await post(server, { type: 'text', content: 'hi' });
    assert.equal(res.status, 202);
    const body = await res.json();
    assert.equal(body.status, 'broadcast');
  } finally {
    server.close();
  }
});

test('POST /events rejects a malformed event with 400 and keeps the server alive', async () => {
  const server = await startTestServer();
  try {
    const res = await post(server, { type: 'not-a-real-type', content: 'hi' });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.reason);

    const res2 = await post(server, { type: 'text', content: 'still alive' });
    assert.equal(res2.status, 202);
  } finally {
    server.close();
  }
});

test('POST /events rejects invalid JSON with 400', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const res = await fetch(`http://localhost:${port}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not json',
    });
    assert.equal(res.status, 400);
  } finally {
    server.close();
  }
});

test('GET /stream responds with an SSE content type', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const controller = new AbortController();
    const res = await fetch(`http://localhost:${port}/stream`, { signal: controller.signal });
    assert.equal(res.headers.get('content-type'), 'text/event-stream');
    controller.abort();
  } finally {
    server.close();
  }
});

test('GET /../ paths cannot escape the public directory', async () => {
  // Uses http.request with an explicit `path` option rather than fetch():
  // fetch's WHATWG URL parsing normalizes ".." out of the URL client-side
  // before the request is ever sent, so it can't exercise this guard.
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const status = await new Promise((resolve, reject) => {
      const req = http.request(
        { host: 'localhost', port, path: '/../package.json', method: 'GET' },
        (res) => resolve(res.statusCode)
      );
      req.on('error', reject);
      req.end();
    });
    assert.equal(status, 403);
  } finally {
    server.close();
  }
});

test('GET / serves the dashboard HTML', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const res = await fetch(`http://localhost:${port}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    const body = await res.text();
    assert.match(body, /id="screen"/);
  } finally {
    server.close();
  }
});

test('POST /events accepts a valid gauge event and returns 202', async () => {
  const server = await startTestServer();
  try {
    const res = await post(server, { type: 'gauge', session_id: 'a', used_tokens: 10, max_tokens: 100 });
    assert.equal(res.status, 202);
    const body = await res.json();
    assert.equal(body.status, 'broadcast');
  } finally {
    server.close();
  }
});

test('POST /events rejects a malformed gauge event with 400 and keeps the server alive', async () => {
  const server = await startTestServer();
  try {
    const res = await post(server, { type: 'gauge', session_id: 'a', used_tokens: 200, max_tokens: 100 });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.reason);

    const res2 = await post(server, { type: 'gauge', session_id: 'a', used_tokens: 10, max_tokens: 100 });
    assert.equal(res2.status, 202);
  } finally {
    server.close();
  }
});

test('GET /stream immediately sends a snapshot message with no live gauge sessions', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const controller = new AbortController();
    const res = await fetch(`http://localhost:${port}/stream`, { signal: controller.signal });
    const [snapshot] = await collectMessages(res, 1);
    assert.deepEqual(snapshot, { type: 'snapshot', sessions: [] });
    controller.abort();
  } finally {
    server.close();
  }
});

test('GET /stream then a later gauge event arrives as a broadcast after the snapshot', async () => {
  const server = await startTestServer();
  try {
    const { port } = server.address();
    const controller = new AbortController();
    const res = await fetch(`http://localhost:${port}/stream`, { signal: controller.signal });
    const messagesPromise = collectMessages(res, 2); // snapshot + gauge

    await post(server, { type: 'gauge', session_id: 'a', used_tokens: 5, max_tokens: 50 });

    const [snapshot, gauge] = await messagesPromise;
    assert.equal(snapshot.type, 'snapshot');
    assert.equal(gauge.type, 'gauge');
    assert.equal(gauge.session_id, 'a');
    controller.abort();
  } finally {
    server.close();
  }
});

test('a browser tab connecting mid-run sees an already-live gauge session in its snapshot', async () => {
  const server = await startTestServer();
  try {
    await post(server, { type: 'gauge', session_id: 'a', used_tokens: 40, max_tokens: 100, cached_tokens: 15 });

    const { port } = server.address();
    const controller = new AbortController();
    const res = await fetch(`http://localhost:${port}/stream`, { signal: controller.signal });
    const [snapshot] = await collectMessages(res, 1);
    assert.equal(snapshot.sessions.length, 1);
    assert.equal(snapshot.sessions[0].session_id, 'a');
    assert.equal(snapshot.sessions[0].used_tokens, 40);
    controller.abort();
  } finally {
    server.close();
  }
});

test('an evict event does not overwrite the session\'s stored gauge values', async () => {
  const server = await startTestServer();
  try {
    await post(server, { type: 'gauge', session_id: 'a', used_tokens: 40, max_tokens: 100 });
    const res = await post(server, { type: 'evict', session_id: 'a', dropped_tokens: 20 });
    assert.equal(res.status, 202);

    const { port } = server.address();
    const controller = new AbortController();
    const streamRes = await fetch(`http://localhost:${port}/stream`, { signal: controller.signal });
    const [snapshot] = await collectMessages(streamRes, 1);
    assert.equal(snapshot.sessions[0].used_tokens, 40);
    controller.abort();
  } finally {
    server.close();
  }
});

test('an evict event for an unknown session_id is accepted and does not create a session', async () => {
  const server = await startTestServer();
  try {
    const res = await post(server, { type: 'evict', session_id: 'never-gauged', dropped_tokens: 100 });
    assert.equal(res.status, 202);

    const { port } = server.address();
    const controller = new AbortController();
    const streamRes = await fetch(`http://localhost:${port}/stream`, { signal: controller.signal });
    const [snapshot] = await collectMessages(streamRes, 1);
    assert.deepEqual(snapshot, { type: 'snapshot', sessions: [] });
    controller.abort();
  } finally {
    server.close();
  }
});

test('an idle gauge session is swept and its removal broadcast as a remove event', async () => {
  const server = await startTestServer({ idleTimeoutMs: 30, sweepIntervalMs: 10 });
  try {
    await post(server, { type: 'gauge', session_id: 'a', used_tokens: 5, max_tokens: 50 });

    const { port } = server.address();
    const controller = new AbortController();
    const res = await fetch(`http://localhost:${port}/stream`, { signal: controller.signal });
    const [, removeMsg] = await collectMessages(res, 2); // snapshot + remove
    assert.equal(removeMsg.type, 'remove');
    assert.equal(removeMsg.session_id, 'a');
    controller.abort();
  } finally {
    server.close();
  }
});

test('the original 6 event types never touch gauge session state', async () => {
  const server = await startTestServer();
  try {
    await post(server, { type: 'text', content: 'hi' });

    const { port } = server.address();
    const controller = new AbortController();
    const res = await fetch(`http://localhost:${port}/stream`, { signal: controller.signal });
    const [snapshot] = await collectMessages(res, 1);
    assert.deepEqual(snapshot, { type: 'snapshot', sessions: [] });
    controller.abort();
  } finally {
    server.close();
  }
});
