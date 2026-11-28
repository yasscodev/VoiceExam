import { getElements } from './js/dom.js';
import { createExaminerController } from './js/examiner.js';
import { SpeechRecognitionCtor, ttsSupported } from './js/speech.js';
import { createStudentController } from './js/student.js';

(() => {
  'use strict';

  const el = getElements();
  const store = window.VoiceExamStore;
  let retryAction = null;

  function showCompatibility() {
    const messages = [];
    if (!ttsSupported) {
      messages.push('Spoken prompts are not supported in this browser. Use Google Chrome on a laptop.');
    }
    if (!SpeechRecognitionCtor) {
      messages.push('Voice commands are not supported in this browser. Use Google Chrome. During an exam you can still use the buttons or type commands and answers.');
    }
    if (messages.length) {
      el.compat.replaceChildren(...messages.map((message) => {
        const p = document.createElement('p');
        p.textContent = message;
        return p;
      }));
      el.compat.hidden = false;
    }
  }

  function reportError(message, onRetry = null, { speakFn = null } = {}) {
    el.errorText.textContent = message;
    el.error.hidden = false;
    retryAction = onRetry;
    el.retry.hidden = !onRetry;
    if (speakFn) speakFn(message);
  }

  function clearError() {
    el.error.hidden = true;
    el.retry.hidden = true;
    retryAction = null;
  }

  const student = createStudentController({ el, store, reportError, clearError });

  function showPanel(name) {
    el.studentRoot.hidden = name !== 'student';
    el.examinerLogin.hidden = name !== 'login';
    el.examinerApp.hidden = name !== 'examiner';
    el.examinerButton.hidden = name !== 'student';
  }

  const examiner = createExaminerController({ el, store, showPanel });

  el.retry.addEventListener('click', () => {
    const action = retryAction;
    clearError();
    if (action) action();
  });

  store.onConnectionChange((connected) => {
    el.connection.hidden = connected;
    if (connected) {
      student.onReconnect();
      examiner.onReconnect();
    }
  });

  showCompatibility();
  showPanel('student');
  student.init();
  examiner.init();
})();
