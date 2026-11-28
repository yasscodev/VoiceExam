'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('submit reads the summary first, and a second submit is needed to finish', async () => {
  const saved = ['window', 'document', 'navigator', 'sessionStorage', 'crypto', 'speechSynthesis', 'SpeechSynthesisUtterance']
    .map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  const setGlobal = (key, value) => Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const element = () => ({
    children: [], handlers: {}, attributes: {}, textContent: '', hidden: false,
    addEventListener(type, handler) { this.handlers[type] = handler; },
    setAttribute(name, value) { this.attributes[name] = value; },
    focus() {},
    append(...nodes) { this.children.push(...nodes); },
    prepend(node) { this.children.unshift(node); },
    replaceChildren(...nodes) { this.children = nodes; }
  });
  const el = new Proxy({}, { get(target, key) { return target[key] ||= element(); } });
  const spoken = [];
  let pendingUtterances = 0;
  let recognition;
  let watcher;
  class Recognition {
    constructor() { recognition = this; }
    start() { this.started = true; }
    abort() { this.started = false; }
  }
  class Utterance { constructor(text) { this.text = text; } }
  const synth = {
    speak(utterance) {
      spoken.push(utterance.text);
      pendingUtterances += 1;
      setImmediate(() => {
        pendingUtterances -= 1;
        if (utterance.onend) utterance.onend();
      });
    },
    cancel() {},
    speaking: false,
    pending: false
  };
  const store = {
    async create() { return { studentToken: 'token' }; },
    setStudentToken() {},
    watch(code, callback) { watcher = callback; return () => {}; },
    patch() { return Promise.resolve(); },
    isConnected() { return true; }
  };
  const settle = async () => {
    for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  const listeningReady = () => Boolean(recognition && recognition.started && pendingUtterances === 0);
  const waitForListening = async () => {
    for (let i = 0; i < 1500 && !listeningReady(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(listeningReady(), 'listening should reopen after the app finishes speaking');
    await settle();
  };
  const say = async (transcript) => {
    await waitForListening();
    const result = [{ transcript }];
    result.isFinal = true;
    recognition.onresult({ resultIndex: 0, results: [result] });
    await waitForListening();
  };
  try {
    setGlobal('window', { isSecureContext: true, SpeechRecognition: Recognition, speechSynthesis: synth, SpeechSynthesisUtterance: Utterance, addEventListener() {} });
    setGlobal('document', {
      addEventListener() {},
      createElement: element,
      createTextNode: (text) => ({ textContent: text })
    });
    setGlobal('navigator', { mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop() {} }] }) } });
    setGlobal('sessionStorage', { getItem: () => null, setItem() {}, removeItem() {} });
    setGlobal('crypto', require('node:crypto').webcrypto);
    setGlobal('speechSynthesis', synth);
    setGlobal('SpeechSynthesisUtterance', Utterance);
    const { createStudentController } = await import('../js/student.js');
    createStudentController({ el, store, reportError() {}, clearError() {} }).init();
    await settle();
    watcher({ status: 'ready', lang: 'en-US', questions: [
      { text: 'Question one?', choices: [] },
      { text: 'Question two?', choices: [] }
    ] });
    await waitForListening();

    await say('Paris');
    await say('confirm');
    await say('Berlin');

    // Next on the last question says so and does not start the submit flow.
    const beforeNext = spoken.length;
    el.next.handlers.click();
    await waitForListening();
    assert.match(spoken.slice(beforeNext).join(' | '), /You are already on the last question/);
    assert.doesNotMatch(spoken.slice(beforeNext).join(' | '), /Say submit again/);

    // First submit: the summary is spoken, and the student is asked to say submit again.
    let mark = spoken.length;
    el.submit.handlers.click();
    await waitForListening();
    const firstSubmit = spoken.slice(mark).join(' | ');
    assert.match(firstSubmit, /You have confirmed 1 of 2 questions\. Waiting confirmation on: 2\./);
    assert.match(firstSubmit, /Say submit again/);
    assert.doesNotMatch(firstSubmit, /before you submit/i);

    // Second submit with an unconfirmed answer is blocked and points to that answer.
    mark = spoken.length;
    el.submit.handlers.click();
    await waitForListening();
    assert.match(spoken.slice(mark).join(' | '), /not submitted yet/);
    assert.match(spoken.slice(mark).join(' | '), /say change to leave this question empty/);
    assert.doesNotMatch(spoken.join(' | '), /Exam submitted/);

    await say('confirm');

    // Next on the last question again says so, and does not submit.
    mark = spoken.length;
    el.next.handlers.click();
    await waitForListening();
    assert.match(spoken.slice(mark).join(' | '), /You are already on the last question/);
    assert.doesNotMatch(spoken.slice(mark).join(' | '), /Say submit again/);

    mark = spoken.length;
    el.submit.handlers.click();
    await waitForListening();
    assert.match(spoken.slice(mark).join(' | '), /You have confirmed 2 of 2 questions/);

    mark = spoken.length;
    el.submit.handlers.click();
    await settle();
    assert.match(spoken.slice(mark).join(' | '), /Exam submitted/);
    for (let i = 0; i < 1500 && pendingUtterances > 0; i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
