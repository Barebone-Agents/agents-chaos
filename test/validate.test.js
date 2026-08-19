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

test('accepts a valid gauge event', () => {
  const result = validateEvent({ type: 'gauge', session_id: 'abc', used_tokens: 100, max_tokens: 1000 });
  assert.equal(result.ok, true);
  assert.equal(result.event.type, 'gauge');
  assert.equal(result.event.session_id, 'abc');
  assert.equal(result.event.used_tokens, 100);
  assert.equal(result.event.max_tokens, 1000);
  assert.ok(Number.isFinite(result.event.timestamp));
});

test('accepts a valid gauge event with cached_tokens', () => {
  const result = validateEvent({ type: 'gauge', session_id: 'abc', used_tokens: 100, max_tokens: 1000, cached_tokens: 40 });
  assert.equal(result.ok, true);
  assert.equal(result.event.cached_tokens, 40);
});

test('gauge event does not require content or media', () => {
  const result = validateEvent({ type: 'gauge', session_id: 'abc', used_tokens: 1, max_tokens: 10 });
  assert.equal(result.ok, true);
  assert.equal(result.event.content, undefined);
});

test('accepts a valid evict event', () => {
  const result = validateEvent({ type: 'evict', session_id: 'abc', dropped_tokens: 500 });
  assert.equal(result.ok, true);
  assert.equal(result.event.type, 'evict');
  assert.equal(result.event.dropped_tokens, 500);
});

test('rejects a gauge or evict event with a missing session_id', () => {
  const gaugeResult = validateEvent({ type: 'gauge', used_tokens: 1, max_tokens: 10 });
  assert.equal(gaugeResult.ok, false);
  assert.match(gaugeResult.reason, /session_id/);

  const evictResult = validateEvent({ type: 'evict', dropped_tokens: 5 });
  assert.equal(evictResult.ok, false);
  assert.match(evictResult.reason, /session_id/);
});

test('rejects a gauge event missing used_tokens', () => {
  const result = validateEvent({ type: 'gauge', session_id: 'abc', max_tokens: 10 });
  assert.equal(result.ok, false);
  assert.match(result.reason, /used_tokens/);
});

test('rejects a gauge event with a non-positive max_tokens', () => {
  const result = validateEvent({ type: 'gauge', session_id: 'abc', used_tokens: 1, max_tokens: 0 });
  assert.equal(result.ok, false);
  assert.match(result.reason, /max_tokens/);
});

test('rejects a gauge event where used_tokens exceeds max_tokens', () => {
  const result = validateEvent({ type: 'gauge', session_id: 'abc', used_tokens: 20, max_tokens: 10 });
  assert.equal(result.ok, false);
  assert.match(result.reason, /cannot exceed max_tokens/);
});

test('accepts a gauge event where used_tokens equals max_tokens', () => {
  const result = validateEvent({ type: 'gauge', session_id: 'abc', used_tokens: 100, max_tokens: 100 });
  assert.equal(result.ok, true);
});

test('accepts a gauge event where cached_tokens equals used_tokens', () => {
  const result = validateEvent({ type: 'gauge', session_id: 'abc', used_tokens: 100, max_tokens: 1000, cached_tokens: 100 });
  assert.equal(result.ok, true);
  assert.equal(result.event.cached_tokens, 100);
});

test('rejects a gauge event where cached_tokens exceeds used_tokens', () => {
  const result = validateEvent({ type: 'gauge', session_id: 'abc', used_tokens: 10, max_tokens: 100, cached_tokens: 20 });
  assert.equal(result.ok, false);
  assert.match(result.reason, /cached_tokens/);
});

test('rejects an evict event with a non-positive dropped_tokens', () => {
  const result = validateEvent({ type: 'evict', session_id: 'abc', dropped_tokens: 0 });
  assert.equal(result.ok, false);
  assert.match(result.reason, /dropped_tokens/);
});
