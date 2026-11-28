/*
 * VoiceExam storage module. The app only talks to window.VoiceExamStore, so the
 * backend can be replaced by rewriting this file. The current backend is the
 * WebSocket server in server.js.
 *
 *   get(code)                        -> session, or null when the code is unknown
 *   set(code, value, { ifAbsent })   -> creates a session (rejects with code "exists")
 *   patch(code, changes, expect)     -> merges changes; `expect` must match the current
 *                                       fields first (rejects with "conflict" or "missing")
 *   watch(code | null, callback)     -> callback(session) on every change; null = all sessions
 *   onConnectionChange(callback)     -> callback(true | false)
 *
 * A request that is in flight when the connection drops rejects with code "offline".
 */
(() => {
  'use strict';

  const MAX_RETRY_MS = 8000;

  let socket = null;
  let connected = false;
  let failures = 0;
  let nextId = 1;
  const pending = new Map();
  const outbox = [];
  const watchers = new Set();
  const connectionListeners = new Set();

  function offlineError() {
    const error = new Error('Lost the connection to the VoiceExam server.');
    error.code = 'offline';
    return error;
  }

  function transmit(message) {
    if (connected) socket.send(JSON.stringify(message));
    else outbox.push(message);
  }

  function request(message) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      transmit({ ...message, id });
    });
  }

  function handleMessage(message) {
    if (message.type === 'session') {
      for (const watcher of [...watchers]) {
        if (watcher.code === null || watcher.code === message.code) {
          watcher.callback(message.session);
        }
      }
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.ok) {
      entry.resolve(message.value);
    } else {
      const error = new Error(message.error);
      error.code = message.errorCode;
      entry.reject(error);
    }
  }

  function setConnected(state) {
    for (const listener of connectionListeners) listener(state);
  }

  function connect() {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    socket = new WebSocket(`${scheme}://${location.host}/ws`);

    socket.addEventListener('open', () => {
      connected = true;
      failures = 0;
      // The server forgets watchers when a socket closes, so subscribe again.
      const codes = new Set([...watchers].map((watcher) => watcher.code));
      for (const code of codes) socket.send(JSON.stringify({ op: 'watch', code }));
      for (const message of outbox.splice(0)) socket.send(JSON.stringify(message));
      setConnected(true);
    });

    socket.addEventListener('message', (event) => handleMessage(JSON.parse(event.data)));

    socket.addEventListener('close', () => {
      connected = false;
      outbox.length = 0;
      for (const entry of pending.values()) entry.reject(offlineError());
      pending.clear();
      setConnected(false);
      failures += 1;
      setTimeout(connect, Math.min(500 * 2 ** failures, MAX_RETRY_MS));
    });
  }

  function watch(code, callback) {
    const watcher = { code: code ?? null, callback };
    watchers.add(watcher);
    if (connected) transmit({ op: 'watch', code: watcher.code });
    return () => watchers.delete(watcher);
  }

  window.VoiceExamStore = {
    get: (code) => request({ op: 'get', code }),
    set: (code, value, { ifAbsent = false } = {}) =>
      request({ op: 'set', code, value, ifAbsent }).then(() => undefined),
    patch: (code, changes, expect) => request({ op: 'patch', code, patch: changes, expect }),
    watch,
    onConnectionChange(callback) {
      connectionListeners.add(callback);
      return () => connectionListeners.delete(callback);
    },
    isConnected: () => connected
  };

  connect();
})();
