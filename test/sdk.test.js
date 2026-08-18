'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { send } = require('../sdk');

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
