'use strict';

const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { WebSocket, WebSocketServer } = require('ws');
const { createSessionStore } = require('./lib/session-store');
const { createAuthRegistry, createProtocolHandler } = require('./lib/protocol');

const PORT = Number(process.env.PORT) || 3000;
const PRUNE_INTERVAL_MS = 60_000;
const HEARTBEAT_INTERVAL_MS = 30_000;

const STATIC_FILES = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/store.js': { file: 'store.js', type: 'text/javascript; charset=utf-8' },
  '/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' },
  '/js/config.js': { file: 'js/config.js', type: 'text/javascript; charset=utf-8' },
  '/js/dom.js': { file: 'js/dom.js', type: 'text/javascript; charset=utf-8' },
  '/js/exam-parser.js': { file: 'js/exam-parser.js', type: 'text/javascript; charset=utf-8' },
  '/js/voice-commands.js': { file: 'js/voice-commands.js', type: 'text/javascript; charset=utf-8' },
  '/js/speech.js': { file: 'js/speech.js', type: 'text/javascript; charset=utf-8' },
  '/js/student.js': { file: 'js/student.js', type: 'text/javascript; charset=utf-8' },
  '/js/examiner.js': { file: 'js/examiner.js', type: 'text/javascript; charset=utf-8' }
};

function createHttpHandler(rootDir) {
  return async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const asset = STATIC_FILES[pathname];
    if (!asset) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    try {
      const body = await fs.readFile(path.join(rootDir, asset.file));
      res.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'no-store' });
      res.end(body);
    } catch (_) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Could not read ${asset.file}`);
    }
  };
}

function sendJson(ws, message) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function createVoiceExamServer({ port = PORT, rootDir = __dirname } = {}) {
  const store = createSessionStore();
  const auth = createAuthRegistry();
  const watchers = new Set();

  function broadcast(code) {
    const session = store.get(code);
    for (const watcher of watchers) {
      if (watcher.code === null || watcher.code === code) {
        sendJson(watcher.ws, { type: 'session', code, session });
      }
    }
  }

  const handleProtocol = createProtocolHandler({
    store,
    auth,
    watchers,
    send: sendJson,
    broadcast
  });

  const server = http.createServer(createHttpHandler(rootDir));
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('error', (err) => {
      if (err.code !== 'WS_ERR_UNSUPPORTED_MESSAGE_LENGTH') {
        console.error('WebSocket connection error:', err.message);
      }
    });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch (_) {
        return;
      }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;

      try {
        const value = handleProtocol(ws, msg);
        if (msg.id !== undefined) sendJson(ws, { id: msg.id, ok: true, value });
      } catch (err) {
        if (msg.id !== undefined) {
          sendJson(ws, {
            id: msg.id,
            ok: false,
            errorCode: err.code || 'error',
            error: err.message
          });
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

  const pruneTimer = setInterval(() => {
    for (const watcher of watchers) {
      if (watcher.code) store.touch(watcher.code);
    }
    for (const code of store.prune()) broadcast(code);
  }, PRUNE_INTERVAL_MS);
  pruneTimer.unref();

  const heartbeatTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref();

  function close() {
    clearInterval(pruneTimer);
    clearInterval(heartbeatTimer);
    for (const ws of wss.clients) ws.terminate();
    return new Promise((resolve) => wss.close(() => server.close(resolve)));
  }

  return { server, wss, store, close, port };
}

function logAddresses(port) {
  console.log(`VoiceExam is running at http://localhost:${port}`);
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === 'IPv4' && !address.internal) {
        console.log(`Other devices on this network can open: http://${address.address}:${port}`);
      }
    }
  }
}

if (require.main === module) {
  const instance = createVoiceExamServer({ port: PORT });
  instance.server.listen(PORT, () => logAddresses(instance.server.address().port));
  const shutdown = () => instance.close().then(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createVoiceExamServer };
