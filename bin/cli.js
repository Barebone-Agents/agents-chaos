#!/usr/bin/env node

'use strict';

const { exec } = require('node:child_process');
const { createServer } = require('../src/server');

const port = process.env.PORT ? Number(process.env.PORT) : 4173;

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`Invalid PORT: "${process.env.PORT}"`);
  process.exit(1);
}

const server = createServer();

server.listen(port, () => {
  const url = `http://localhost:${port}`;
  console.log(`agents-chaos running at ${url}`);
  console.log('');
  console.log('Send an event with:');
  console.log(`  curl -X POST ${url}/events -H "Content-Type: application/json" -d '{"type":"text","content":"hello"}'`);
  console.log('');

  const openCommand = process.platform === 'win32'
    ? `start "" "${url}"`
    : process.platform === 'darwin'
      ? `open "${url}"`
      : `xdg-open "${url}"`;

  // port is guaranteed a valid integer 0-65535 by the check above, so url
  // (and therefore openCommand) can't carry shell metacharacters here.
  exec(openCommand, () => {});
});
