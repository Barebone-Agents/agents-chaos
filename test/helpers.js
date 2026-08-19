'use strict';

// Reads Server-Sent Events off a fetch() Response body until `count`
// messages have been parsed, then resolves with them in order. Used by
// both server.test.js and sdk.test.js to assert on SSE message sequences.
function collectMessages(streamRes, count) {
  return new Promise((resolve, reject) => {
    const messages = [];
    const reader = streamRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    function pump() {
      reader.read().then(({ done, value }) => {
        if (done) {
          resolve(messages);
          return;
        }
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop();
        for (const part of parts) {
          const line = part.split('\n').find((l) => l.startsWith('data: '));
          if (line) {
            messages.push(JSON.parse(line.slice('data: '.length)));
            if (messages.length >= count) {
              resolve(messages);
              return;
            }
          }
        }
        pump();
      }, reject);
    }

    pump();
  });
}

module.exports = { collectMessages };
