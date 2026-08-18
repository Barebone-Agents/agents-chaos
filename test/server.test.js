'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createServer } = require('../src/server');

function startTestServer() {
  const server = createServer();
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
