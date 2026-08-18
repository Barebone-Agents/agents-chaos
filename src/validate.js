'use strict';

const TYPES = new Set(['command', 'text', 'link', 'error', 'image', 'video']);
const MAX_MEDIA_LENGTH = 2 * 1024 * 1024; // ~2MB of base64 characters

function validateEvent(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, reason: 'body must be a JSON object' };
  }

  const { type, content, media, timestamp } = body;

  if (typeof type !== 'string' || !TYPES.has(type)) {
    return { ok: false, reason: `type must be one of: ${[...TYPES].join(', ')}` };
  }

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

  const resolvedTimestamp = Number.isFinite(timestamp) ? timestamp : Date.now();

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

module.exports = { validateEvent, TYPES };
