'use strict';

const crypto = require('node:crypto');

const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const ALLOWED_LANGS = new Set(['en-US', 'fr-FR', 'ar-SA']);
const WAITING_TTL_MS = 30 * 60 * 1000;
const ACTIVE_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_SESSIONS = 2000;
const MAX_QUESTIONS = 200;
const MAX_ANSWER_LENGTH = 8000;

class StoreError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'StoreError';
    this.code = code;
  }
}

function validateCode(code) {
  if (typeof code !== 'string' || !CODE_RE.test(code)) {
    throw new StoreError('bad-request', 'Invalid pairing code.');
  }
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitize(record) {
  if (!record) return null;
  const { studentToken: _secret, ...publicFields } = record;
  return structuredClone(publicFields);
}

function checkExpect(session, expect) {
  if (!expect || typeof expect !== 'object') return;
  for (const [key, value] of Object.entries(expect)) {
    const actual = session[key] === undefined ? null : session[key];
    const expected = value === undefined ? null : value;
    if (actual !== expected) {
      throw new StoreError('conflict', `Expected ${key} to be ${JSON.stringify(expected)}.`);
    }
  }
}

function validateQuestions(questions) {
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > MAX_QUESTIONS) {
    throw new StoreError('bad-request', 'Exam must include between 1 and 200 questions.');
  }
  return questions.map((q, index) => {
    if (!q || typeof q !== 'object' || typeof q.text !== 'string' || !q.text.trim()) {
      throw new StoreError('bad-request', `Question ${index + 1} is invalid.`);
    }
    const rawChoices = Array.isArray(q.choices) ? q.choices : [];
    const choices = rawChoices.slice(0, 12).map((choice) => {
      if (!choice || typeof choice !== 'object' || typeof choice.label !== 'string' || typeof choice.text !== 'string') {
        throw new StoreError('bad-request', `Choice in question ${index + 1} is invalid.`);
      }
      return { label: choice.label.trim().slice(0, 4), text: choice.text.trim() };
    });
    return { number: index + 1, text: q.text.trim(), choices };
  });
}

function validateAnswers(answers, maxIndex) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    throw new StoreError('bad-request', 'Answers must be an object.');
  }
  const clean = {};
  for (const [key, value] of Object.entries(answers)) {
    const idx = Number(key);
    if (!Number.isInteger(idx) || idx < 0 || (maxIndex > 0 && idx >= maxIndex)) {
      throw new StoreError('bad-request', 'Invalid answer index.');
    }
    if (typeof value !== 'string') {
      throw new StoreError('bad-request', 'Answer value must be text.');
    }
    clean[idx] = value.slice(0, MAX_ANSWER_LENGTH);
  }
  return clean;
}

function applyStudentPatch(session, changes) {
  const allowedKeys = new Set(['status', 'answers', 'answered', 'current', 'startedAt', 'submittedAt']);
  for (const key of Object.keys(changes)) {
    if (!allowedKeys.has(key)) {
      throw new StoreError('forbidden', `Students cannot modify "${key}".`);
    }
  }
  if (changes.status !== undefined) {
    const allowedFromReady = changes.status === 'started' && ['ready', 'started'].includes(session.status);
    const allowedToSubmit = changes.status === 'submitted' && ['ready', 'started', 'submitted'].includes(session.status);
    if (!allowedFromReady && !allowedToSubmit) {
      throw new StoreError('conflict', `Cannot transition from ${session.status} to ${changes.status}.`);
    }
    session.status = changes.status;
  }
  if (changes.answers !== undefined) {
    session.answers = validateAnswers(changes.answers, session.questions.length);
  }
  if (changes.answered !== undefined) {
    if (!Number.isInteger(changes.answered) || changes.answered < 0) {
      throw new StoreError('bad-request', 'Invalid answered count.');
    }
    session.answered = changes.answered;
  }
  if (changes.current !== undefined) {
    if (!Number.isInteger(changes.current) || changes.current < 0) {
      throw new StoreError('bad-request', 'Invalid question index.');
    }
    session.current = changes.current;
  }
  if (changes.startedAt !== undefined && typeof changes.startedAt === 'number') {
    session.startedAt = session.startedAt || changes.startedAt;
  }
  if (changes.submittedAt !== undefined && typeof changes.submittedAt === 'number') {
    session.submittedAt = session.submittedAt || changes.submittedAt;
  }
}

function applyExaminerPatch(session, changes, examinerName) {
  const nextStatus = changes.status;
  if (nextStatus === 'paired') {
    if (session.status !== 'waiting') {
      throw new StoreError('conflict', 'Code is no longer waiting to be paired.');
    }
    if (typeof changes.student !== 'string' || !changes.student.trim() || typeof changes.cls !== 'string' || !changes.cls.trim()) {
      throw new StoreError('bad-request', 'Student and class are required.');
    }
    session.status = 'paired';
    session.student = changes.student.trim().slice(0, 120);
    session.cls = changes.cls.trim().slice(0, 120);
    session.prof = examinerName;
    session.pairedAt = Date.now();
    return;
  }

  if (session.prof !== examinerName) {
    throw new StoreError('forbidden', 'This student is paired with another examiner.');
  }

  if (nextStatus === 'ready') {
    if (session.status !== 'paired') {
      throw new StoreError('conflict', 'Exam can only be sent to a paired device.');
    }
    session.questions = validateQuestions(changes.questions);
    session.lang = ALLOWED_LANGS.has(changes.lang) ? changes.lang : 'en-US';
    session.status = 'ready';
    session.sentAt = Date.now();
    return;
  }

  if (nextStatus === 'submitted') {
    if (!['ready', 'started', 'submitted'].includes(session.status)) {
      throw new StoreError('conflict', 'Only an active exam can be force-submitted.');
    }
    session.status = 'submitted';
    session.submittedAt = session.submittedAt || Date.now();
    return;
  }

  throw new StoreError('bad-request', 'Unsupported examiner update.');
}

function createSessionStore() {
  const sessions = new Map();

  return {
    create(code) {
      validateCode(code);
      if (sessions.has(code)) {
        throw new StoreError('exists', `Code ${code} is already in use.`);
      }
      if (sessions.size >= MAX_SESSIONS) {
        this.prune();
        if (sessions.size >= MAX_SESSIONS) {
          throw new StoreError('capacity', 'Too many active sessions. Please try again shortly.');
        }
      }
      const now = Date.now();
      const studentToken = crypto.randomBytes(24).toString('hex');
      const record = {
        code,
        studentToken,
        status: 'waiting',
        student: null,
        cls: null,
        prof: null,
        questions: [],
        lang: 'en-US',
        answers: {},
        answered: 0,
        current: 0,
        createdAt: now,
        pairedAt: null,
        sentAt: null,
        startedAt: null,
        submittedAt: null,
        updatedAt: now
      };
      sessions.set(code, record);
      return { session: sanitize(record), studentToken };
    },

    get(code) {
      validateCode(code);
      return sanitize(sessions.get(code));
    },

    list() {
      return [...sessions.values()].map(sanitize);
    },

    verifyStudentToken(code, token) {
      if (!CODE_RE.test(code || '')) return false;
      const session = sessions.get(code);
      return Boolean(session && safeEqual(session.studentToken, token));
    },

    patch(code, changes, expect, actor) {
      validateCode(code);
      const session = sessions.get(code);
      if (!session) throw new StoreError('missing', `No session with code ${code}.`);
      if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
        throw new StoreError('bad-request', 'Patch payload must be an object.');
      }
      checkExpect(session, expect);

      if (actor.role === 'student') {
        if (!safeEqual(session.studentToken, actor.token)) {
          throw new StoreError('unauthorized', 'Invalid student session token.');
        }
        applyStudentPatch(session, changes);
      } else if (actor.role === 'examiner') {
        applyExaminerPatch(session, changes, actor.name);
      } else {
        throw new StoreError('unauthorized', 'Authentication required.');
      }

      session.updatedAt = Date.now();
      return sanitize(session);
    },

    remove(code, actor) {
      validateCode(code);
      if (!actor || actor.role !== 'examiner') {
        throw new StoreError('unauthorized', 'Only an examiner can remove a session.');
      }
      const session = sessions.get(code);
      if (!session) throw new StoreError('missing', `No session with code ${code}.`);
      if (session.prof && session.prof !== actor.name) {
        throw new StoreError('forbidden', 'This student is paired with another examiner.');
      }
      sessions.delete(code);
      return true;
    },

    touch(code, now = Date.now()) {
      const session = sessions.get(code);
      if (session && session.status === 'waiting') session.updatedAt = now;
    },

    prune(now = Date.now()) {
      const removed = [];
      for (const [code, session] of sessions.entries()) {
        const age = now - session.updatedAt;
        const limit = session.status === 'waiting' ? WAITING_TTL_MS : ACTIVE_TTL_MS;
        if (age > limit) {
          sessions.delete(code);
          removed.push(code);
        }
      }
      return removed;
    },

    size() {
      return sessions.size;
    }
  };
}

module.exports = {
  CODE_RE,
  StoreError,
  createSessionStore,
  validateCode
};
