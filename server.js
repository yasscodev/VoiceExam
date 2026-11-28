'use strict';

const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { WebSocket, WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const FILES = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/store.js': { file: 'store.js', type: 'text/javascript; charset=utf-8' },
  '/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' }
};
const MAX_CODE_LENGTH = 16;

const sessions = new Map();
const watchers = new Set();

class StoreError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const asset = FILES[pathname];
  if (!asset) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  try {
    const body = await fs.readFile(path.join(__dirname, asset.file));
    res.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'no-store' });
    res.end(body);
  } catch (_) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Could not read ${asset.file}`);
  }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });

function send(ws, message) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function clone(session) {
  return structuredClone(session);
}

function validateCode(code) {
  if (typeof code !== 'string' || !code || code.length > MAX_CODE_LENGTH) {
    throw new StoreError('bad-request', 'Invalid session code.');
  }
}

function checkExpect(session, expect) {
  for (const [key, value] of Object.entries(expect || {})) {
    if (session[key] !== value) {
      throw new StoreError('conflict', `Expected ${key} to be ${JSON.stringify(value)}.`);
    }
  }
}

function broadcast(code) {
  const session = sessions.get(code);
  for (const watcher of watchers) {
    if (watcher.code === null || watcher.code === code) {
      send(watcher.ws, { type: 'session', code, session: clone(session) });
    }
  }
}

function run(ws, msg) {
  const { op, code } = msg;

  if (op === 'watch') {
    const target = code ?? null;
    if (target !== null) validateCode(target);
    for (const old of watchers) {
      if (old.ws === ws && old.code === target) watchers.delete(old);
    }
    watchers.add({ ws, code: target });
    if (target === null) {
      for (const session of sessions.values()) {
        send(ws, { type: 'session', code: session.code, session: clone(session) });
      }
    } else {
      const session = sessions.get(target);
      send(ws, { type: 'session', code: target, session: session ? clone(session) : null });
    }
    return null;
  }

  validateCode(code);
  switch (op) {
    case 'get':
      return sessions.has(code) ? clone(sessions.get(code)) : null;

    case 'set': {
      if (msg.ifAbsent && sessions.has(code)) {
        throw new StoreError('exists', `Code ${code} is already in use.`);
      }
      const now = Date.now();
      sessions.set(code, { createdAt: now, ...msg.value, code, updatedAt: now });
      broadcast(code);
      return null;
    }

    case 'patch': {
      const session = sessions.get(code);
      if (!session) throw new StoreError('missing', `No session with code ${code}.`);
      checkExpect(session, msg.expect);
      const changes = { ...msg.patch };
      delete changes.code;
      Object.assign(session, changes, { updatedAt: Date.now() });
      broadcast(code);
      return clone(session);
    }

    default:
      throw new StoreError('bad-request', `Unknown operation ${op}.`);
  }
}

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (_) {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    try {
      const value = run(ws, msg);
      if (msg.id !== undefined) send(ws, { id: msg.id, ok: true, value });
    } catch (err) {
      if (msg.id !== undefined) {
        send(ws, { id: msg.id, ok: false, errorCode: err.code || 'error', error: err.message });
      } else {
        console.error(err);
      }
    }
  });

  ws.on('close', () => {
    for (const watcher of watchers) {
      if (watcher.ws === ws) watchers.delete(watcher);
    }
  });
});

server.listen(PORT, () => {
  console.log(`VoiceExam is running at http://localhost:${PORT}`);
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === 'IPv4' && !address.internal) {
        console.log(`Other devices on this network can open: http://${address.address}:${PORT}`);
      }
    }
  }
});
