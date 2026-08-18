'use strict';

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

module.exports = { send };
