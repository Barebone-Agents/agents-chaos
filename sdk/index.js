'use strict';

const crypto = require('node:crypto');

const DEFAULT_URL = 'http://localhost:4173';

async function send(event, options = {}) {
  const base = options.url || process.env.AGENTS_CHAOS_URL || DEFAULT_URL;
  const res = await fetch(`${base}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
  });

  const body = await res.json();

  if (!res.ok) {
    throw new Error(body.reason || `agents-chaos: server rejected event (${res.status})`);
  }

  return body;
}

// Creates an independent gauge client with its own session_id and its own
// used_tokens history for evict detection. The default sendGauge export
// below is one such client, created once per process; call createClient()
// directly when you need more than one independent context window in the
// same process (e.g. examples/fake-agent.js simulating several concurrent
// agents). Note: sendGauge calls on a given client must be awaited
// sequentially, not fired concurrently — concurrent calls would race on
// reading/writing lastUsedTokens and could miss or duplicate an evict.
function createClient() {
  const session_id = crypto.randomUUID();
  let lastUsedTokens = null;

  async function sendGauge({ used_tokens, max_tokens, cached_tokens }, options = {}) {
    // Note: if this evict POST succeeds but the gauge POST below then fails
    // (e.g. a network blip) and the caller retries, lastUsedTokens is still
    // the old value, so the retry will fire another evict for the same
    // drop. Acceptable for this lightweight instrumentation SDK — a rare,
    // narrow edge case, not worth the complexity of a two-phase commit.
    if (lastUsedTokens !== null && used_tokens < lastUsedTokens) {
      await send({
        type: 'evict',
        session_id,
        dropped_tokens: lastUsedTokens - used_tokens,
      }, options);
    }

    const result = await send({
      type: 'gauge',
      session_id,
      used_tokens,
      max_tokens,
      cached_tokens,
    }, options);

    lastUsedTokens = used_tokens;
    return result;
  }

  return { sendGauge, session_id };
}

const defaultClient = createClient();

module.exports = { send, sendGauge: defaultClient.sendGauge, createClient };
