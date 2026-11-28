/*
 * VoiceExam client storage module. The app talks only to window.VoiceExamStore,
 * so the transport/backend can be swapped by replacing this file.
 */
(() => {
  'use strict';

  const MAX_RETRY_MS = 8000;

  let socket = null;
  let connected = false;
  let failures = 0;
  let nextId = 1;
  let studentToken = null;
  let examinerToken = null;

  const pending = new Map();
  const outbox = [];
  const watchers = new Set();
  const snapshotListeners = new Set();
  const connectionListeners = new Set();

  function offlineError() {
    const error = new Error('Lost the connection to the VoiceExam server.');
    error.code = 'offline';
    return error;
  }

  function withAuth(message) {
    return {
      ...message,
      ...(studentToken ? { studentToken } : {}),
      ...(examinerToken ? { examinerToken } : {})
    };
  }

  function transmit(message) {
    if (connected) socket.send(JSON.stringify(withAuth(message)));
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
    if (message.type === 'snapshot') {
      for (const listener of [...snapshotListeners]) listener(message.sessions || []);
      return;
    }
    if (message.type === 'session') {
      for (const watcher of [...watchers]) {
        if (watcher.code === null || watcher.code === message.code) {
          watcher.callback(message.session, message.code);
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
      const codes = new Set([...watchers].map((watcher) => watcher.code));
      for (const code of codes) socket.send(JSON.stringify(withAuth({ op: 'watch', code })));
      for (const message of outbox.splice(0)) socket.send(JSON.stringify(withAuth(message)));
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

  function watch(code, callback, { onSnapshot } = {}) {
    const watcher = { code: code ?? null, callback };
    watchers.add(watcher);
    if (onSnapshot) snapshotListeners.add(onSnapshot);
    if (connected) transmit({ op: 'watch', code: watcher.code });
    return () => {
      watchers.delete(watcher);
      if (onSnapshot) snapshotListeners.delete(onSnapshot);
      const stillWatching = [...watchers].some((w) => w.code === watcher.code);
      if (!stillWatching && connected) transmit({ op: 'unwatch', code: watcher.code });
    };
  }

  window.VoiceExamStore = {
    async create(code) {
      const result = await request({ op: 'create', code });
      studentToken = result.studentToken;
      return result;
    },
    setStudentToken(token) {
      studentToken = token || null;
    },
    getStudentToken() {
      return studentToken;
    },
    async loginExaminer(name) {
      const result = await request({ op: 'loginExaminer', name });
      examinerToken = result.token;
      return result;
    },
    async logoutExaminer() {
      try {
        if (examinerToken && connected) await request({ op: 'logoutExaminer' });
      } finally {
        examinerToken = null;
      }
    },
    get: (code) => request({ op: 'get', code }),
    patch: (code, changes, expect) => request({ op: 'patch', code, patch: changes, expect }),
    unpair: (code) => request({ op: 'unpair', code }),
    watch,
    onConnectionChange(callback) {
      connectionListeners.add(callback);
      return () => connectionListeners.delete(callback);
    },
    isConnected: () => connected
  };

  connect();
})();
