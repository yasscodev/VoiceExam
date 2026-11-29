'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const WebSocket = require('ws');

const { createSessionStore } = require('../lib/session-store');
const { createVoiceExamServer } = require('../server');

async function loadClientModules() {
  const [parser, commands, speech] = await Promise.all([
    import('../js/exam-parser.js'),
    import('../js/voice-commands.js'),
    import('../js/speech.js')
  ]);
  return { parser, commands, speech };
}

test('pairing code remains silent, including after reload', async () => {
  const savedGlobals = new Map(
    ['window', 'document', 'sessionStorage', 'crypto'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)])
  );
  const setGlobal = (key, value) => Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const storage = new Map();
  const element = () => ({
    children: [],
    handlers: {},
    textContent: '',
    addEventListener(type, handler) { this.handlers[type] = handler; },
    setAttribute() {},
    focus() {},
    append(...nodes) { this.children.push(...nodes); },
    prepend(node) { this.children.unshift(node); }
  });
  const el = new Proxy({}, { get(target, key) { return target[key] ||= element(); } });
  const sessions = new Map();
  let token;
  let watcher;
  const store = {
    async create(code) {
      token = 'student-token';
      sessions.set(code, { code, status: 'waiting' });
      return { studentToken: token };
    },
    async get(code) { return sessions.get(code); },
    setStudentToken(value) { token = value; },
    watch(code, callback) { watcher = callback; return () => {}; }
  };

  try {
    setGlobal('window', { addEventListener() {} });
    setGlobal('document', {
      addEventListener() {},
      createElement: element,
      createTextNode: (text) => ({ textContent: text })
    });
    setGlobal('sessionStorage', {
      getItem: (key) => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key)
    });
    setGlobal('crypto', require('node:crypto').webcrypto);
    const { createStudentController } = await import('../js/student.js');
    const controller = () => createStudentController({ el, store, reportError: assert.fail, clearError() {} });
    const settle = () => new Promise((resolve) => setImmediate(resolve));

    controller().init();
    await settle();
    assert.match(el.pairCode.textContent, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal(el.log.children.length, 0);

    el.newCode.handlers.click();
    await settle();
    assert.equal(el.log.children.length, 0);
    const code = el.pairCode.textContent;

    controller().init();
    await settle();
    assert.equal(el.pairCode.textContent, code);
    assert.equal(el.log.children.length, 0);

    const paired = { status: 'paired', student: 'Amina Haddad', prof: 'Prof. Driss Bennani' };
    watcher(paired);
    const welcome = 'Welcome, Amina Haddad. You are paired with Prof. Driss Bennani. Waiting for the exam.';
    assert.equal(el.pairStatus.textContent, welcome);
    assert.equal(el.log.children[0].children[1].textContent, welcome);
    watcher(paired);
    assert.equal(el.log.children.length, 1);
  } finally {
    for (const [key, descriptor] of savedGlobals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test('pairing code inputs advance, navigate, and accept pasted codes', async () => {
  const savedDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  let focused;
  const element = () => ({
    value: '',
    handlers: {},
    addEventListener(type, handler) { this.handlers[type] = handler; },
    focus() { focused = this; },
    select() {},
    replaceChildren() {},
    append() {}
  });
  const inputs = Array.from({ length: 6 }, element);
  const el = new Proxy({ pairInputs: inputs }, { get(target, key) { return target[key] ||= element(); } });

  try {
    Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: { createElement: element } });
    const { createExaminerController } = await import('../js/examiner.js');
    createExaminerController({ el, store: {}, showPanel() {} }).init();

    inputs[0].value = 'a';
    inputs[0].handlers.input();
    assert.equal(focused, inputs[1]);
    inputs[1].handlers.keydown({ key: 'Backspace', preventDefault() {} });
    assert.equal(inputs[0].value, '');
    assert.equal(focused, inputs[0]);

    inputs[2].handlers.paste({
      clipboardData: { getData: () => 'ab cd23' },
      preventDefault() {}
    });
    assert.equal(inputs.map((input) => input.value).join(''), 'abcd23');
    assert.equal(focused, inputs[5]);
    inputs[5].handlers.keydown({ key: 'ArrowLeft', preventDefault() {} });
    assert.equal(focused, inputs[4]);

    inputs[4].handlers.paste({
      clipboardData: { getData: () => 'abc' },
      preventDefault() {}
    });
    assert.equal(inputs.map((input) => input.value).join(''), 'abcd23');
    assert.equal(el.pairError.hidden, false);

    el.canvasAll.handlers.click();
    assert.match(el.exMessage.textContent, /No student answers were uploaded/);
  } finally {
    if (savedDocument) Object.defineProperty(globalThis, 'document', savedDocument);
    else delete globalThis.document;
  }
});

test('spoken command help names every supported command in each language', async () => {
  const { LANG_PACKS } = await import('../js/config.js');
  const { matchCommand } = await import('../js/voice-commands.js');
  const commands = ['repeat', 'before', 'next', 'summary', 'submit', 'confirm', 'change', 'keywords'];

  for (const pack of Object.values(LANG_PACKS)) {
    assert.deepEqual(
      pack.commandHelp.slice(1, 9).map((instruction) => matchCommand(instruction.split(/[,،]/)[0])),
      commands
    );
  }
});

test('confirm reminder speaks the saved answer before the confirm and change words', async () => {
  const { LANG_PACKS } = await import('../js/config.js');
  const confirmWords = { 'en-US': 'confirm', 'fr-FR': 'confirmer', 'ar-SA': 'تأكيد' };

  for (const [lang, pack] of Object.entries(LANG_PACKS)) {
    const reminder = pack.confirmReminder('Paris');
    assert.ok(reminder.indexOf('Paris') < reminder.indexOf(confirmWords[lang]), lang);
  }
});

test('speech pauses recognition during prompts and respects the listening toggle', async () => {
  const keys = ['window', 'speechSynthesis', 'SpeechSynthesisUtterance'];
  const saved = new Map(keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const setGlobal = (key, value) => Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  let recognition;
  const spoken = [];
  const heard = [];
  let cancelled = 0;
  class Recognition {
    constructor() { recognition = this; }
    start() { this.started = true; }
    abort() { this.started = false; }
  }
  class Utterance {
    constructor(text) { this.text = text; }
  }
  const synth = {
    speaking: true,
    pending: false,
    speak(utterance) { spoken.push(utterance); },
    cancel() { cancelled += 1; }
  };
  let controller;
  try {
    setGlobal('window', { SpeechRecognition: Recognition, speechSynthesis: synth, SpeechSynthesisUtterance: Utterance });
    setGlobal('speechSynthesis', synth);
    setGlobal('SpeechSynthesisUtterance', Utterance);
    const { createSpeechController } = await import('../js/speech.js?barge-in-test');
    controller = createSpeechController({
      interimEl: {},
      onInput: (text) => heard.push(text),
      onError: assert.fail,
      onLog() {},
      onStatusChange() {}
    });
    controller.setRunningCheck(() => true);
    controller.setupRecognition();
    controller.say([{ text: 'Question.' }, { text: 'Option A.' }]);
    assert.equal(recognition.started, false);
    assert.equal(controller.isSpeaking(), true);
    assert.equal(spoken.length, 1);
    assert.equal(spoken[0].rate, 0.85);
    controller.enableListening();
    assert.equal(controller.isSpeaking(), false);
    assert.equal(recognition.started, true);
    spoken[0].onend();
    assert.equal(spoken.length, 1);

    controller.say([{ text: 'Question.' }, { text: 'Option A.' }]);
    assert.equal(recognition.started, false);
    const final = [{ transcript: 'my answer' }];
    final.isFinal = true;
    recognition.onresult({ resultIndex: 0, results: [final] });
    assert.deepEqual(heard, []);
    spoken[1].onend();
    await new Promise((resolve) => setTimeout(resolve, 350));
    assert.equal(spoken[2].text, 'Option A.');
    spoken[2].onend();
    assert.equal(recognition.started, true);
    recognition.onresult({ resultIndex: 0, results: [final] });
    assert.deepEqual(heard, ['my answer']);
    controller.stopListening();
    recognition.onresult({ resultIndex: 0, results: [final] });
    recognition.onend();
    await new Promise((resolve) => setTimeout(resolve, 350));
    assert.equal(recognition.started, false);
    assert.deepEqual(heard, ['my answer']);
    assert.ok(cancelled >= 2);
  } finally {
    if (controller) {
      controller.cancelSpeech();
      controller.stopListening();
    }
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

function connectWs(port) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    let nextId = 1;
    const pending = new Map();
    const events = [];

    ws.on('open', () => resolve({
      ws,
      events,
      req(msg) {
        return new Promise((res) => {
          const id = nextId++;
          pending.set(id, res);
          ws.send(JSON.stringify({ ...msg, id }));
        });
      },
      close() {
        return new Promise((res) => {
          if (ws.readyState === WebSocket.CLOSED) return res();
          ws.once('close', res);
          ws.close();
        });
      }
    }));

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'session' || msg.type === 'snapshot') {
        events.push(msg);
      } else if (pending.has(msg.id)) {
        const resolveReq = pending.get(msg.id);
        pending.delete(msg.id);
        resolveReq(msg);
      }
    });

    ws.on('error', reject);
  });
}

function httpGet(port, pathname) {
  return new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}${pathname}`, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], body }));
    }).on('error', reject);
  });
}

test('exam-parser handles empty, unusual, A-H choices, and long questions', async () => {
  const { parser } = await loadClientModules();

  assert.deepEqual(parser.parseExam('   \n\n  '), []);

  const multiLine = parser.parseExam([
    '1.',
    'What is the capital of Morocco?',
    'A) Casablanca',
    'B. Rabat',
    'F: Fez',
    '',
    '2. Long line',
    'continues here'
  ].join('\n'));

  assert.equal(multiLine.length, 2);
  assert.equal(multiLine[0].text, 'What is the capital of Morocco?');
  assert.deepEqual(multiLine[0].choices, [
    { label: 'A', text: 'Casablanca' },
    { label: 'B', text: 'Rabat' },
    { label: 'F', text: 'Fez' }
  ]);
  assert.equal(multiLine[1].text, 'Long line continues here');

  const longText = `1. ${'word '.repeat(250)}`;
  const longParsed = parser.parseExam(longText);
  assert.equal(longParsed.length, 1);
  assert.ok(longParsed[0].text.length > 1000);
});

test('exam-parser reads roman numerals without blank lines and keeps C/D choices', async () => {
  const { parser } = await loadClientModules();
  const { questions, warnings } = parser.analyzeExam([
    'i. What is 2+2?',
    'A) 3',
    'B) 4',
    'C) 5',
    'D) 6',
    'ii. Capital of France?',
    'A) Paris',
    'B) Rome'
  ].join('\n'));

  assert.deepEqual(warnings, []);
  assert.deepEqual(questions.map((q) => [q.number, q.text, q.choices.length]), [
    [1, 'What is 2+2?', 4],
    [2, 'Capital of France?', 2]
  ]);
  assert.deepEqual(questions[0].choices[2], { label: 'C', text: '5' });
});

test('analyzeExam warns about out-of-order numbers and merged questions', async () => {
  const { parser } = await loadClientModules();
  const { questions, warnings } = parser.analyzeExam([
    'i. Alpha',
    'A) one',
    'B) two',
    'iii. Beta',
    'A) three',
    'B) four',
    '3. Gamma',
    'ii. Delta',
    'A) only'
  ].join('\n'));

  assert.equal(questions[0].choices[1].text, 'two iii. Beta');
  assert.equal(questions[1].text, 'Gamma ii. Delta');
  assert.deepEqual(warnings, [
    'Line 4: "iii." is out of order, so check the numbering.',
    'Line 7: question 3 is out of order (expected 2).',
    'Line 8: "ii." is out of order, so check the numbering.',
    'Question 1 has a choice label twice. Two questions may have been merged; check the blank lines.',
    'Question 2 has only one answer choice.'
  ]);
});

test('voice-commands supports multilingual commands, escape prefix, and MCQ disambiguation', async () => {
  const { commands } = await loadClientModules();

  assert.equal(commands.matchCommand('Please, repeat the question!'), 'repeat');
  assert.equal(commands.matchCommand('Next question'), 'next');
  assert.equal(commands.matchCommand('go back'), 'before');
  assert.equal(commands.matchCommand('yes'), 'confirm');
  assert.equal(commands.matchCommand('summary'), 'summary');

  // French & Arabic commands
  assert.equal(commands.matchCommand('confirmer'), 'confirm');
  assert.equal(commands.matchCommand('suivant'), 'next');
  assert.equal(commands.matchCommand('répéter'), 'repeat');
  assert.equal(commands.matchCommand('تأكيد'), 'confirm');
  assert.equal(commands.matchCommand('التالي'), 'next');

  // Escape prefix lets command words be submitted as literal answers
  assert.deepEqual(commands.stripAnswerEscape('answer submit'), { escaped: true, text: 'submit' });
  assert.deepEqual(commands.stripAnswerEscape('My answer is before'), { escaped: true, text: 'before' });
  assert.deepEqual(commands.stripAnswerEscape('Rabat'), { escaped: false, text: 'Rabat' });

  const choices = [
    { label: 'A', text: 'Casablanca' },
    { label: 'B', text: 'Rabat' }
  ];
  assert.equal(commands.resolveChoiceAnswer('be', choices), 'B) Rabat');
  assert.equal(commands.resolveChoiceAnswer('option a', choices), 'A) Casablanca');
  assert.equal(commands.resolveChoiceAnswer('Casablanca', choices), 'A) Casablanca');
  // Without choices, homophones must NOT be rewritten
  assert.equal(commands.resolveChoiceAnswer('be', []), 'be');
});

test('speech splitSpeechChunks splits long strings cleanly without losing words', async () => {
  const { speech } = await loadClientModules();
  const short = 'Hello world.';
  assert.deepEqual(speech.splitSpeechChunks(short, 180), [short]);

  const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i + 1} is fairly detailed.`).join(' ');
  const chunks = speech.splitSpeechChunks(long, 180);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 180);
  }
  assert.equal(chunks.join(' '), long);
});

test('session-store enforces tokens, CAS, role guards, and TTL pruning', () => {
  const store = createSessionStore();
  const { session, studentToken } = store.create('ABCD23');
  assert.equal(session.studentToken, undefined);
  assert.ok(studentToken.length >= 32);

  // Student cannot pair or forge grade
  assert.throws(
    () => store.patch('ABCD23', { status: 'graded', grade: 20 }, null, { role: 'student', token: studentToken }),
    (err) => err.code === 'forbidden'
  );

  // Examiner pairs
  const paired = store.patch(
    'ABCD23',
    { status: 'paired', student: 'Amina Haddad', cls: 'CS101' },
    { status: 'waiting' },
    { role: 'examiner', name: 'Prof. Samira Alaoui' }
  );
  assert.equal(paired.status, 'paired');

  // Second examiner race fails with conflict
  assert.throws(
    () => store.patch(
      'ABCD23',
      { status: 'paired', student: 'Youssef', cls: 'CS101' },
      { status: 'waiting' },
      { role: 'examiner', name: 'Prof. Samira Alaoui' }
    ),
    (err) => err.code === 'conflict'
  );

  // Prune removes old waiting sessions
  store.create('WXYZ45');
  const future = Date.now() + 31 * 60 * 1000;
  const pruned = store.prune(future);
  assert.deepEqual(pruned, ['WXYZ45']);
  assert.equal(store.get('WXYZ45'), null);
  assert.ok(store.get('ABCD23'));
});

test('session-store keeps a waiting code alive only when touched', () => {
  const store = createSessionStore();
  const { session: created } = store.create('DDDD23');
  const t0 = created.updatedAt;
  store.touch('DDDD23', t0 + 25 * 60 * 1000);
  assert.deepEqual(store.prune(t0 + 40 * 60 * 1000), []);
  assert.deepEqual(store.prune(t0 + 60 * 60 * 1000), ['DDDD23']);
});

test('server HTTP whitelist and full WebSocket lifecycle, security, and unpair', async () => {
  const instance = createVoiceExamServer({ port: 0 });
  await new Promise((resolve) => instance.server.listen(0, resolve));
  const { port } = instance.server.address();

  try {
    // 1. HTTP whitelist checks and UI structure checks
    const home = await httpGet(port, '/');
    assert.equal(home.status, 200);
    assert.equal(home.body.includes('id="gate"'), false);
    assert.equal(home.body.includes('id="grade"'), false);
    assert.ok(home.body.includes('id="btn-new-code"'));
    assert.equal(home.body.includes('id="btn-replay-code"'), false);
    assert.equal((await httpGet(port, '/js/student.js')).status, 200);
    assert.ok(home.body.includes('id="btn-canvas-all"'));
    assert.equal((await httpGet(port, '/server.js')).status, 404);
    assert.equal((await httpGet(port, '/lib/session-store.js')).status, 404);
    assert.equal((await httpGet(port, '/../package.json')).status, 404);

    const student = await connectWs(port);
    const examiner = await connectWs(port);
    const snooper = await connectWs(port);

    // 2. Snooper cannot watch(null) or get sessions
    const snoopWatch = await snooper.req({ op: 'watch', code: null });
    assert.equal(snoopWatch.ok, false);
    assert.equal(snoopWatch.errorCode, 'unauthorized');

    // 3. Student creates session
    const created = await student.req({ op: 'create', code: 'QWER23' });
    assert.equal(created.ok, true);
    const { studentToken } = created.value;
    assert.ok(studentToken);

    // Snooper cannot read or forge grade on student's code
    const snoopGet = await snooper.req({ op: 'get', code: 'QWER23' });
    assert.equal(snoopGet.errorCode, 'unauthorized');
    const studentForge = await student.req({
      op: 'patch',
      code: 'QWER23',
      studentToken,
      patch: { status: 'graded', grade: 20 }
    });
    assert.equal(studentForge.errorCode, 'forbidden');

    // 4. Examiner logs in and receives snapshot
    const { EXAMINER_NAME } = await import('../js/config.js');
    const login = await examiner.req({ op: 'loginExaminer', name: EXAMINER_NAME });
    assert.equal(login.ok, true);
    assert.equal(login.value.name, EXAMINER_NAME);
    const examinerToken = login.value.token;

    const watchAll = await examiner.req({ op: 'watch', code: null, examinerToken });
    assert.equal(watchAll.ok, true);
    assert.ok(examiner.events.some((e) => e.type === 'snapshot' && e.sessions.length === 1));

    // 5. Pair -> Send -> Answer -> Submit -> Grade -> Conflict on stale regrade
    const paired = await examiner.req({
      op: 'patch',
      code: 'QWER23',
      examinerToken,
      expect: { status: 'waiting' },
      patch: { status: 'paired', student: 'Amina Haddad', cls: 'Computer Science 101' }
    });
    assert.equal(paired.ok, true);
    assert.equal(paired.value.prof, EXAMINER_NAME);

    const sent = await examiner.req({
      op: 'patch',
      code: 'QWER23',
      examinerToken,
      expect: { status: 'paired' },
      patch: {
        status: 'ready',
        lang: 'en-US',
        questions: [{ number: 1, text: 'Capital?', choices: [{ label: 'B', text: 'Rabat' }] }]
      }
    });
    assert.equal(sent.ok, true);

    const progress = await student.req({
      op: 'patch',
      code: 'QWER23',
      studentToken,
      patch: { status: 'started', answers: { 0: 'B) Rabat' }, answered: 1, current: 0 }
    });
    assert.equal(progress.ok, true);

    const submitted = await student.req({
      op: 'patch',
      code: 'QWER23',
      studentToken,
      patch: { status: 'submitted', submittedAt: Date.now() }
    });
    assert.equal(submitted.ok, true);
    assert.equal(submitted.value.status, 'submitted');

    // Unsupported grade update is rejected
    const unsupportedGrade = await examiner.req({
      op: 'patch',
      code: 'QWER23',
      examinerToken,
      patch: { status: 'graded', grade: 18.5 }
    });
    assert.equal(unsupportedGrade.ok, false);
    assert.equal(unsupportedGrade.errorCode, 'bad-request');

    // 6. Unpair frees student
    const unpaired = await examiner.req({ op: 'unpair', code: 'QWER23', examinerToken });
    assert.equal(unpaired.ok, true);
    const afterUnpair = await examiner.req({ op: 'get', code: 'QWER23', examinerToken });
    assert.equal(afterUnpair.value, null);

    // 7. Rate limiter blocks rapid guessing (>60 requests)
    const burst = await Promise.all(
      Array.from({ length: 65 }, () => snooper.req({ op: 'get', code: 'QWER23' }))
    );
    assert.ok(burst.some((r) => !r.ok && r.errorCode === 'rate-limited'));

    // 8. Oversized payload > 256KB closes with 1009
    const big = await connectWs(port);
    const closeCode = await new Promise((resolve) => {
      big.ws.once('close', (code) => resolve(code));
      big.ws.send(JSON.stringify({ id: 1, op: 'create', code: 'BIG234', pad: 'x'.repeat(300 * 1024) }));
    });
    assert.equal(closeCode, 1009);

    await Promise.all([student.close(), examiner.close(), snooper.close()]);
  } finally {
    await instance.close();
  }
});
