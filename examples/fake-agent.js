#!/usr/bin/env node

'use strict';

const { send, createClient } = require('../sdk');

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

async function chaosLoop() {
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

// Simulates several concurrent agent context windows, each independently
// growing and occasionally compacting (a sharp drop in used_tokens), so the
// CONTEXT WINDOWS bars fill at different rates with occasional crumbles.
const SESSION_COUNT = 4;
const MAX_TOKENS_OPTIONS = [8000, 32000, 100000, 200000];

function makeSession(index) {
  return {
    client: createClient(),
    max_tokens: MAX_TOKENS_OPTIONS[index % MAX_TOKENS_OPTIONS.length],
    used_tokens: 0,
    cached_tokens: 0,
  };
}

async function gaugeStep(session, index) {
  const growth = Math.floor(Math.random() * 2000);
  session.used_tokens = Math.min(session.max_tokens, session.used_tokens + growth);
  session.cached_tokens = Math.floor(session.used_tokens * 0.4);

  // once a session is over 85% full, there's a chance of a simulated
  // compaction: used_tokens drops sharply, which the SDK will detect and
  // report as an evict event.
  if (session.used_tokens > session.max_tokens * 0.85 && Math.random() < 0.3) {
    session.used_tokens = Math.floor(session.used_tokens * 0.3);
    session.cached_tokens = Math.floor(session.used_tokens * 0.4);
  }

  try {
    await session.client.sendGauge({
      used_tokens: session.used_tokens,
      max_tokens: session.max_tokens,
      cached_tokens: session.cached_tokens,
    });
    console.log(`gauge session ${index}: ${session.used_tokens}/${session.max_tokens}`);
  } catch (err) {
    console.error(`gauge session ${index} failed to send:`, err.message);
  }
}

async function gaugeLoop() {
  const sessions = Array.from({ length: SESSION_COUNT }, (_, i) => makeSession(i));

  while (true) {
    const index = Math.floor(Math.random() * sessions.length);
    await gaugeStep(sessions[index], index);
    const delay = 300 + Math.random() * 600;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

chaosLoop();
gaugeLoop();
