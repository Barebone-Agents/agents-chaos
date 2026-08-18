#!/usr/bin/env python3
"""Minimal example agent for agents-chaos, using only the Python stdlib.

Run `npx agents-chaos` in one terminal, then `python examples/fake_agent.py`
in another.
"""

import json
import random
import time
import urllib.request

URL = "http://localhost:4173/events"

COMMANDS = ["$ curl -s api.example.com", "$ ls -la", "$ make test"]
TEXTS = ["reading file", "parsing response", "ok"]
LINKS = ["https://arxiv.org", "https://news.ycombinator.com"]
ERRORS = ["500", "connection reset", "timeout"]

# Same 1x1 transparent PNG used by the JS example, reused for image/video
# events here too -- this is just enough bytes to exercise the schema.
TINY_MEDIA = (
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lE"
    "QVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


def random_event():
    kind = random.choice(["command", "text", "link", "error", "image", "video"])
    if kind == "command":
        return {"type": kind, "content": random.choice(COMMANDS)}
    if kind == "text":
        return {"type": kind, "content": random.choice(TEXTS)}
    if kind == "link":
        return {"type": kind, "content": random.choice(LINKS)}
    if kind == "error":
        return {"type": kind, "content": random.choice(ERRORS)}
    return {"type": kind, "media": TINY_MEDIA}


def send(event):
    data = json.dumps(event).encode("utf-8")
    req = urllib.request.Request(
        URL, data=data, headers={"Content-Type": "application/json"}, method="POST"
    )
    with urllib.request.urlopen(req) as res:
        return res.status


if __name__ == "__main__":
    while True:
        evt = random_event()
        try:
            status = send(evt)
            print("sent", evt["type"], status)
        except Exception as err:  # noqa: BLE001 - example script, keep it simple
            print("failed to send event:", err)
        time.sleep(random.uniform(0.3, 0.9))
