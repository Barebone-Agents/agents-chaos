'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { validateEvent } = require('./validate');
const { StateStore } = require('./state');
const { Broadcaster } = require('./broadcaster');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

function serveStatic(req, res) {
  const reqPath = req.url === '/' ? '/index.html' : req.url;
  const filePath = path.join(PUBLIC_DIR, reqPath);
  const relative = path.relative(PUBLIC_DIR, filePath);

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function createServer(options = {}) {
  const stateStore = new StateStore(options);
  const broadcaster = new Broadcaster(stateStore);

  stateStore.on('remove', (session_id) => {
    broadcaster.broadcast({ type: 'remove', session_id });
  });

  return http.createServer(async (req, res) => {
    try {
      if (req.method === 'POST' && req.url === '/events') {
        let body;
        try {
          const raw = await readBody(req);
          body = raw ? JSON.parse(raw) : {};
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ reason: 'body must be valid JSON' }));
          return;
        }

        const result = validateEvent(body);
        if (!result.ok) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ reason: result.reason }));
          return;
        }

        // Only gauge/evict touch session state; the original 6 event types
        // stay exactly as fire-and-forget as they were before this merge.
        if (result.event.type === 'gauge') {
          stateStore.upsertGauge(result.event);
        } else if (result.event.type === 'evict') {
          stateStore.touch(result.event.session_id);
        }

        broadcaster.broadcast(result.event);
        res.writeHead(202, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'broadcast', clients: broadcaster.clientCount }));
        return;
      }

      if (req.method === 'GET' && req.url === '/stream') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write('\n');
        broadcaster.addClient(res);
        req.on('close', () => broadcaster.removeClient(res));
        return;
      }

      if (req.method === 'GET') {
        serveStatic(req, res);
        return;
      }

      res.writeHead(405);
      res.end('Method not allowed');
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ reason: 'internal server error' }));
      } else {
        res.end();
      }
    }
  }).on('close', () => stateStore.stop());
}

module.exports = { createServer };
