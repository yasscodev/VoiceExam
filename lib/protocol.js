'use strict';

const crypto = require('node:crypto');
const { StoreError, validateCode } = require('./session-store');

const DEMO_EXAMINERS = new Set(['Prof. Samira Alaoui', 'Prof. Driss Bennani']);

function createRateLimiter({ maxRequests = 60, windowMs = 10_000 } = {}) {
  const buckets = new WeakMap();

  return {
    check(ws) {
      const now = Date.now();
      let bucket = buckets.get(ws);
      if (!bucket || now - bucket.start > windowMs) {
        bucket = { start: now, count: 0 };
        buckets.set(ws, bucket);
      }
      bucket.count += 1;
      if (bucket.count > maxRequests) {
        throw new StoreError('rate-limited', 'Too many requests. Please wait a few seconds.');
      }
    }
  };
}

function createAuthRegistry() {
  const examinerTokens = new Map();

  // Replace this demo check with real OIDC/Microsoft Entra ID JWT validation for production.
  function verifyExaminerLogin(msg) {
    const name = typeof msg.name === 'string' && msg.name.trim() ? msg.name.trim() : 'Prof. Samira Alaoui';
    if (!DEMO_EXAMINERS.has(name)) {
      throw new StoreError('unauthorized', 'Unknown examiner account.');
    }
    const token = crypto.randomBytes(24).toString('hex');
    examinerTokens.set(token, { name, createdAt: Date.now() });
    return { token, name };
  }

  function resolveExaminer(token) {
    if (typeof token !== 'string' || !token) return null;
    return examinerTokens.get(token) || null;
  }

  function revokeExaminer(token) {
    if (typeof token === 'string') examinerTokens.delete(token);
  }

  return { verifyExaminerLogin, resolveExaminer, revokeExaminer };
}

function createProtocolHandler({ store, auth, watchers, send, broadcast }) {
  const limiter = createRateLimiter();

  function resolveActor(msg, code) {
    const examiner = auth.resolveExaminer(msg.examinerToken);
    if (examiner) return { role: 'examiner', name: examiner.name };
    if (code && store.verifyStudentToken(code, msg.studentToken)) {
      return { role: 'student', token: msg.studentToken };
    }
    return null;
  }

  function addWatcher(ws, code) {
    for (const old of watchers) {
      if (old.ws === ws && old.code === code) watchers.delete(old);
    }
    watchers.add({ ws, code });
  }

  return function handleMessage(ws, msg) {
    limiter.check(ws);
    const { op, code } = msg;

    switch (op) {
      case 'loginExaminer': {
        return auth.verifyExaminerLogin(msg);
      }

      case 'logoutExaminer': {
        auth.revokeExaminer(msg.examinerToken);
        for (const w of watchers) {
          if (w.ws === ws && w.code === null) watchers.delete(w);
        }
        return null;
      }

      case 'watch': {
        const target = code ?? null;
        if (target === null) {
          if (!auth.resolveExaminer(msg.examinerToken)) {
            throw new StoreError('unauthorized', 'Examiner sign-in required to monitor sessions.');
          }
          addWatcher(ws, null);
          send(ws, { type: 'snapshot', sessions: store.list() });
          return null;
        }
        validateCode(target);
        if (!resolveActor(msg, target)) {
          throw new StoreError('unauthorized', 'Valid session token required to watch this device.');
        }
        addWatcher(ws, target);
        send(ws, { type: 'session', code: target, session: store.get(target) });
        return null;
      }

      case 'unwatch': {
        const target = code ?? null;
        for (const old of watchers) {
          if (old.ws === ws && old.code === target) watchers.delete(old);
        }
        return null;
      }

      case 'create': {
        const result = store.create(code);
        addWatcher(ws, code);
        broadcast(code);
        return result;
      }

      case 'get': {
        validateCode(code);
        if (!resolveActor(msg, code)) {
          throw new StoreError('unauthorized', 'Sign in as examiner or provide a valid session token.');
        }
        return store.get(code);
      }

      case 'patch': {
        validateCode(code);
        const actor = resolveActor(msg, code);
        if (!actor) {
          throw new StoreError('unauthorized', 'Valid student or examiner credentials required.');
        }
        const updated = store.patch(code, msg.patch, msg.expect, actor);
        broadcast(code);
        return updated;
      }

      case 'unpair': {
        validateCode(code);
        const actor = resolveActor(msg, code);
        store.remove(code, actor);
        broadcast(code);
        return true;
      }

      default:
        throw new StoreError('bad-request', `Unknown operation ${op}.`);
    }
  };
}

module.exports = {
  createAuthRegistry,
  createProtocolHandler
};
