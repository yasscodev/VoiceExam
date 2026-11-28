'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('listening opens after the guide, and Space only stops speech to let the student answer', async () => {
  const saved = new Map(
    ['window', 'document', 'navigator', 'sessionStorage', 'crypto', 'speechSynthesis', 'SpeechSynthesisUtterance']
      .map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)])
  );
  const setGlobal = (key, value) => Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const element = () => ({
    children: [], handlers: {}, attributes: {}, textContent: '',
    addEventListener(type, handler) { this.handlers[type] = handler; },
    setAttribute(name, value) { this.attributes[name] = value; },
    focus() {},
    append(...nodes) { this.children.push(...nodes); },
    prepend(node) { this.children.unshift(node); },
    replaceChildren(...nodes) { this.children = nodes; }
  });
  const el = new Proxy({}, { get(target, key) { return target[key] ||= element(); } });
  const documentHandlers = {};
  const pending = [];
  const errors = [];
  const spoken = [];
  let recognition;
  let watcher;
  let stoppedTracks = 0;
  class Recognition {
    constructor() { recognition = this; }
    start() { this.started = true; }
    abort() { this.started = false; }
  }
  class Utterance { constructor(text) { this.text = text; } }
  // Each utterance finishes on the next tick, unless holdSpeech keeps it speaking until cancelled.
  let holdSpeech = false;
  const synth = {
    speak(utterance) {
      spoken.push(utterance.text);
      if (holdSpeech) {
        this.speaking = true;
        return;
      }
      setImmediate(() => { if (utterance.onend) utterance.onend(); });
    },
    cancel() { this.speaking = false; },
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
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  const waitFor = async (check, message) => {
    for (let i = 0; i < 1500 && !check(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(check(), message);
  };
  const pressSpace = (target = { closest: () => null }, extra = {}) => {
    const event = { key: ' ', target, preventDefault() { this.prevented = true; }, ...extra };
    documentHandlers.keydown(event);
    return event;
  };
  const granted = () => ({ getTracks: () => [{ stop() { stoppedTracks += 1; } }] });
  try {
    setGlobal('window', { isSecureContext: true, SpeechRecognition: Recognition, speechSynthesis: synth, SpeechSynthesisUtterance: Utterance, addEventListener() {} });
    setGlobal('document', {
      addEventListener(type, handler) { if (type === 'keydown') documentHandlers.keydown = handler; },
      createElement: element,
      createTextNode: (text) => ({ textContent: text })
    });
    setGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise((resolve, reject) => pending.push({ resolve, reject })) } });
    setGlobal('sessionStorage', { getItem: () => null, setItem() {}, removeItem() {} });
    setGlobal('crypto', require('node:crypto').webcrypto);
    setGlobal('speechSynthesis', synth);
    setGlobal('SpeechSynthesisUtterance', Utterance);
    const { createStudentController } = await import('../js/student.js');
    createStudentController({ el, store, reportError: (...args) => errors.push(args), clearError() {} }).init();
    await settle();
    watcher({ status: 'ready', lang: 'en-US', questions: [{ text: 'Question?', choices: [] }] });
    // The welcome guide is speaking, and the microphone is requested now so listening can open when it ends.
    await settle();
    assert.equal(pending.length, 1);
    assert.equal(recognition, undefined);
    assert.match(el.status.textContent, /permission/i);

    // Space inside a text field, a key repeat, or with Ctrl is ignored and does not stop the guide.
    const spokenDuringGuide = spoken.length;
    assert.equal(pressSpace({ closest: (sel) => (sel.includes('textarea') ? {} : null) }).prevented, undefined);
    assert.equal(pressSpace(undefined, { repeat: true }).prevented, true);
    assert.equal(pressSpace(undefined, { ctrlKey: true }).prevented, undefined);
    assert.equal(spoken.length, spokenDuringGuide);

    // Permission granted while the guide plays: listening waits for the guide, then opens by itself.
    pending[0].resolve(granted());
    await settle();
    assert.equal(stoppedTracks, 1);
    assert.notEqual(recognition && recognition.started, true);
    await waitFor(() => recognition.started === true, 'listening should open after the guide ends');
    assert.match(el.status.textContent, /^Waiting for an answer or a command\./);
    assert.equal(spoken.some((text) => /Listening (on|off)/i.test(text)), false);

    // Space while listening and the app is silent does nothing.
    const spokenSilent = spoken.length;
    assert.equal(pressSpace().prevented, true);
    assert.equal(recognition.started, true);
    assert.equal(spoken.length, spokenSilent);

    // A captured answer is read back, and listening resumes automatically afterward.
    const heard = [{ transcript: 'Paris' }];
    heard.isFinal = true;
    recognition.onresult({ resultIndex: 0, results: [heard] });
    assert.match(el.answer.textContent, /Paris/);
    await waitFor(() => recognition.started === true, 'listening should resume after the readback');

    // While a readback is still speaking, Space stops it and starts listening at once, with no spoken cue.
    holdSpeech = true;
    const berlin = [{ transcript: 'Berlin' }];
    berlin.isFinal = true;
    recognition.onresult({ resultIndex: 0, results: [berlin] });
    await settle();
    assert.equal(recognition.started, false);
    const spokenBeforeSpace = spoken.length;
    const spaceEvent = pressSpace();
    assert.equal(spaceEvent.prevented, true);
    assert.equal(recognition.started, true);
    assert.equal(spoken.length, spokenBeforeSpace);
    holdSpeech = false;
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
