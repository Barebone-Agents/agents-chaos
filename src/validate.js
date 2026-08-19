'use strict';

const TYPES = new Set(['command', 'text', 'link', 'error', 'image', 'video', 'gauge', 'evict']);
const MAX_MEDIA_LENGTH = 2 * 1024 * 1024; // ~2MB of base64 characters
const STATEFUL_TYPES = new Set(['gauge', 'evict']);

function isFiniteNonNegative(n) {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

function validateEvent(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, reason: 'body must be a JSON object' };
  }

  const { type, timestamp } = body;

  if (typeof type !== 'string' || !TYPES.has(type)) {
    return { ok: false, reason: `type must be one of: ${[...TYPES].join(', ')}` };
  }

  const resolvedTimestamp = Number.isFinite(timestamp) ? timestamp : Date.now();

  if (STATEFUL_TYPES.has(type)) {
    return validateStatefulEvent(type, body, resolvedTimestamp);
  }

  const { content, media } = body;
  const hasContent = typeof content === 'string' && content.length > 0;
  const hasMedia = typeof media === 'string' && media.length > 0;

  if (!hasContent && !hasMedia) {
    return { ok: false, reason: 'event must include non-empty content or media' };
  }

  if (hasMedia && media.length > MAX_MEDIA_LENGTH) {
    return { ok: false, reason: 'media exceeds the 2MB limit' };
  }

  if (hasMedia && !media.startsWith('data:')) {
    return { ok: false, reason: 'media must be a data: URI' };
  }

  return {
    ok: true,
    event: {
      type,
      content: hasContent ? content : '',
      media: hasMedia ? media : undefined,
      timestamp: resolvedTimestamp,
    },
  };
}

// gauge/evict carry no content or media — they validate on session_id plus
// their own numeric fields instead. Split out to keep validateEvent's main
// body focused on the original 6 types' content/media rules.
function validateStatefulEvent(type, body, resolvedTimestamp) {
  const { session_id } = body;

  if (typeof session_id !== 'string' || session_id.length === 0) {
    return { ok: false, reason: 'session_id must be a non-empty string' };
  }

  if (type === 'gauge') {
    const { used_tokens, max_tokens, cached_tokens } = body;

    if (!isFiniteNonNegative(used_tokens)) {
      return { ok: false, reason: 'used_tokens must be a non-negative number' };
    }
    if (typeof max_tokens !== 'number' || !Number.isFinite(max_tokens) || max_tokens <= 0) {
      return { ok: false, reason: 'max_tokens must be a positive number' };
    }
    if (used_tokens > max_tokens) {
      return { ok: false, reason: 'used_tokens cannot exceed max_tokens' };
    }

    let resolvedCached;
    if (cached_tokens !== undefined) {
      if (!isFiniteNonNegative(cached_tokens)) {
        return { ok: false, reason: 'cached_tokens must be a non-negative number' };
      }
      if (cached_tokens > used_tokens) {
        return { ok: false, reason: 'cached_tokens cannot exceed used_tokens' };
      }
      resolvedCached = cached_tokens;
    }

    return {
      ok: true,
      event: {
        type,
        session_id,
        used_tokens,
        max_tokens,
        cached_tokens: resolvedCached,
        timestamp: resolvedTimestamp,
      },
    };
  }

  // type === 'evict'
  const { dropped_tokens } = body;
  if (typeof dropped_tokens !== 'number' || !Number.isFinite(dropped_tokens) || dropped_tokens <= 0) {
    return { ok: false, reason: 'dropped_tokens must be a positive number' };
  }

  return {
    ok: true,
    event: { type, session_id, dropped_tokens, timestamp: resolvedTimestamp },
  };
}

module.exports = { validateEvent, TYPES };
