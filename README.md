# agents-chaos

A black-and-white ambient screen that visualizes live AI agent activity as a dense ASCII/data-terminal HUD — commands, text, links, errors, images, video streaming in from any agent that can make an HTTP request, rendered as scattered readouts over a live particle chart and log feed, alongside per-session context-window bars (sand-like fill for used tokens, a settled/fresh split for cache, and a crumble on eviction).

No login. No persistence. No agent labeling. Point one or many agents at it and watch.

## Quickstart

```bash
npx agents-chaos
```

This starts a local server (default `http://localhost:4173`), opens your browser to the screen, and prints a ready-to-run `curl` example.

Send an event from anywhere:

```bash
curl -X POST http://localhost:4173/events \
  -H "Content-Type: application/json" \
  -d '{"type":"text","content":"hello from my agent"}'
```

Try the bundled example agent to see the full effect:

```bash
node examples/fake-agent.js
# or
python examples/fake_agent.py
```

## Event schema

```json
{
  "type": "command | text | link | error | image | video",
  "content": "string — required unless media is set",
  "media": "optional — base64 data URI, for image/video types",
  "timestamp": "optional — epoch ms, server stamps it if omitted"
}
```

- `content` or `media` must be non-empty — at least one is required.
- `media`, if present, must be a `data:` URI (e.g. `data:image/png;base64,...`) — anything else is rejected.
- `media` is capped at ~2MB of base64 characters.
- Panels have no persistent identity: nothing is saved, nothing is replayed. If no browser tab is open when you POST, the event is simply dropped.

### Context-window events

Two more event types track per-session token usage instead of one-off activity:

```json
// gauge — sent on every meaningful token-count change
{
  "type": "gauge",
  "session_id": "string — client-generated, opaque, never rendered",
  "used_tokens": 12000,
  "max_tokens": 200000,
  "cached_tokens": 8000,
  "timestamp": "optional — epoch ms; server stamps it if omitted"
}

// evict — sent when used_tokens drops sharply (e.g. a compaction)
{
  "type": "evict",
  "session_id": "string",
  "dropped_tokens": 15000,
  "timestamp": "optional — epoch ms; server stamps it if omitted"
}
```

- `session_id` routes updates to the right bar server-side — it's never displayed.
- `cached_tokens`, if present, must be `<= used_tokens`.
- A session with no gauge event for 30 seconds has its bar fade out automatically.
- The JS SDK (below) fires `evict` for you — you never construct one by hand.

## JS SDK

```js
const { send } = require('agents-chaos');

await send({ type: 'command', content: '$ pytest -q' });
```

`send(event, options)` posts to `http://localhost:4173` by default. Override with `options.url` or the `AGENTS_CHAOS_URL` env var.

For context windows, use `createClient()` instead of raw `send()`:

```js
const { createClient } = require('agents-chaos');

const client = createClient();
await client.sendGauge({ used_tokens: 12000, max_tokens: 200000, cached_tokens: 8000 });
```

Each `createClient()` call gets its own random `session_id` and its own
`used_tokens` history. `sendGauge` auto-detects evictions: if a later call's
`used_tokens` is lower than the previous call's, it fires an `evict` event for
you first. Await each `sendGauge` call before starting the next one on the same
client — concurrent calls on one client can race on that history.

A ready-to-use default client is also exported directly:

```js
const { sendGauge } = require('agents-chaos');

await sendGauge({ used_tokens: 500, max_tokens: 100000 });
```

## Python

No published package — just POST JSON with the stdlib:

```python
import json, urllib.request

def send(event):
    data = json.dumps(event).encode("utf-8")
    req = urllib.request.Request(
        "http://localhost:4173/events",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    urllib.request.urlopen(req)

send({"type": "text", "content": "hello from python"})
```

See `examples/fake_agent.py` for a fuller example.

## Any other language

`POST /events` with a JSON body matching the schema above. That's the whole integration surface.

## Development

```bash
npm test
```

Runs the full test suite via Node's built-in test runner.

## License

MIT
