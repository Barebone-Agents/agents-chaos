'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateEvent } = require('../src/validate');

test('accepts a valid command event', () => {
  const result = validateEvent({ type: 'command', content: '$ ls' });
  assert.equal(result.ok, true);
  assert.equal(result.event.type, 'command');
  assert.equal(result.event.content, '$ ls');
});

test('accepts a valid text event', () => {
  const result = validateEvent({ type: 'text', content: 'thinking...' });
  assert.equal(result.ok, true);
});

test('accepts a valid link event', () => {
  const result = validateEvent({ type: 'link', content: 'https://example.com' });
  assert.equal(result.ok, true);
});

test('accepts a valid error event', () => {
  const result = validateEvent({ type: 'error', content: 'timeout' });
  assert.equal(result.ok, true);
});

test('accepts a valid image event with media and no content', () => {
  const result = validateEvent({ type: 'image', media: 'data:image/png;base64,AAAA' });
  assert.equal(result.ok, true);
  assert.equal(result.event.media, 'data:image/png;base64,AAAA');
  assert.equal(result.event.content, '');
});

test('accepts a valid video event with media', () => {
  const result = validateEvent({ type: 'video', media: 'data:video/mp4;base64,AAAA' });
  assert.equal(result.ok, true);
});

test('defaults timestamp to now when omitted', () => {
  const before = Date.now();
  const result = validateEvent({ type: 'text', content: 'hi' });
  const after = Date.now();
  assert.ok(result.event.timestamp >= before && result.event.timestamp <= after);
});

test('preserves an explicit timestamp', () => {
  const result = validateEvent({ type: 'text', content: 'hi', timestamp: 12345 });
  assert.equal(result.event.timestamp, 12345);
});

test('falls back to now when timestamp is NaN or Infinity', () => {
  const before = Date.now();
  const nanResult = validateEvent({ type: 'text', content: 'hi', timestamp: NaN });
  const infResult = validateEvent({ type: 'text', content: 'hi', timestamp: Infinity });
  const after = Date.now();
  assert.ok(nanResult.event.timestamp >= before && nanResult.event.timestamp <= after);
  assert.ok(infResult.event.timestamp >= before && infResult.event.timestamp <= after);
});

test('rejects a missing type', () => {
  const result = validateEvent({ content: 'hi' });
  assert.equal(result.ok, false);
  assert.match(result.reason, /type/);
});

test('rejects an unknown type', () => {
  const result = validateEvent({ type: 'tweet', content: 'hi' });
  assert.equal(result.ok, false);
});

test('rejects an event with neither content nor media', () => {
  const result = validateEvent({ type: 'text', content: '' });
  assert.equal(result.ok, false);
  assert.match(result.reason, /content or media/);
});

test('rejects media over the 2MB limit', () => {
  const oversized = 'A'.repeat(2 * 1024 * 1024 + 1);
  const result = validateEvent({ type: 'image', media: oversized });
  assert.equal(result.ok, false);
  assert.match(result.reason, /2MB/);
});

test('rejects media that is not a data: URI', () => {
  const result = validateEvent({ type: 'image', media: 'http://attacker.example/beacon.gif' });
  assert.equal(result.ok, false);
  assert.match(result.reason, /data: URI/);
});

test('accepts a data: URI for video media', () => {
  const result = validateEvent({ type: 'video', media: 'data:video/mp4;base64,AAAA' });
  assert.equal(result.ok, true);
});

test('rejects a non-object body', () => {
  const result = validateEvent(null);
  assert.equal(result.ok, false);
});

test('rejects content that is not a string', () => {
  const result = validateEvent({ type: 'text', content: 123 });
  assert.equal(result.ok, false);
});

test('rejects media that is not a string', () => {
  const result = validateEvent({ type: 'image', media: 12345 });
  assert.equal(result.ok, false);
});

test('rejects an empty object', () => {
  const result = validateEvent({});
  assert.equal(result.ok, false);
});
