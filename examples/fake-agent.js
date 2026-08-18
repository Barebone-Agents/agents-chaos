#!/usr/bin/env node

'use strict';

const { send } = require('../sdk');

// A minimal 1x1 transparent PNG, reused as a stand-in for both image and
// video media in this example — the point is to exercise the schema and
// SDK, not to ship real sample media.
const TINY_MEDIA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const COMMANDS = ['$ pip install httpx', '$ node build.js', '$ git status', '$ pytest -q'];
const TEXTS = ['thinking...', 'reading file', 'summarizing', 'ok'];
const LINKS = ['https://huggingface.co/models', 'https://docs.python.org', 'https://github.com/org/repo'];
const ERRORS = ['timeout', '404', 'error', 'retrying'];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function randomEvent() {
  const type = pick(['command', 'text', 'link', 'error', 'image', 'video']);
  switch (type) {
    case 'command':
      return { type, content: pick(COMMANDS) };
    case 'text':
      return { type, content: pick(TEXTS) };
    case 'link':
      return { type, content: pick(LINKS) };
    case 'error':
      return { type, content: pick(ERRORS) };
    case 'image':
      return { type, media: TINY_MEDIA };
    case 'video':
      return { type, media: TINY_MEDIA };
    default:
      throw new Error(`unreachable type: ${type}`);
  }
}

async function loop() {
  while (true) {
    const event = randomEvent();
    try {
      await send(event);
      console.log('sent', event.type);
    } catch (err) {
      console.error('failed to send event:', err.message);
    }
    const delay = 300 + Math.random() * 600;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

loop();
