import {
  CODE_ALPHABET,
  MAX_CODE_ATTEMPTS,
  PROMPT_LANG,
  SESSION_STORAGE_KEY,
  getLangPack
} from './config.js';
import { logEntry } from './dom.js';
import { SpeechRecognitionCtor, createSpeechController } from './speech.js';
import { matchCommand, resolveChoiceAnswer, stripAnswerEscape } from './voice-commands.js';

function generatePairingCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte & 31]).join('');
}

function loadSavedSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.code === 'string' && typeof parsed.studentToken === 'string') {
      return parsed;
    }
  } catch (_) {
    /* ignore storage errors */
  }
  return null;
}

function saveSessionRef(code, studentToken) {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ code, studentToken }));
  } catch (_) {
    /* ignore storage errors */
  }
}

function clearSavedSession() {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch (_) {
    /* ignore storage errors */
  }
}

export function createStudentController({ el, store, reportError, clearError }) {
  const state = { questions: [], answers: [], index: 0, running: false, lang: PROMPT_LANG, submitPending: false };
  const device = {
    code: null,
    latest: null,
    creating: false,
    examStarted: false,
    announcedPair: false,
    submitted: false,
    submittedAt: null,
    startedAt: null,
    lostSession: false,
    progressDirty: false,
    retryDelayMs: 2000,
    retryTimer: null,
    unwatch: null
  };
  let listeningPending = false;
  let listeningRequest = 0;
  let microphoneReady = false;
  let speechStatus = { speaking: false, wantListening: false, listeningEnabled: false };

  const speech = createSpeechController({
    interimEl: el.interim,
    onInput: (raw, source) => handleInput(raw, source),
    onError: (msg, retry, { speak = true, recognitionError = false } = {}) => {
      if (recognitionError) microphoneReady = false;
      reportError(msg, recognitionError ? toggleListening : retry, {
        speakFn: speak ? (m) => speech.say(m, { resume: false }) : null
      });
    },
    onLog: (who, text) => logEntry(el.log, who, text),
    onStatusChange: (status) => {
      speechStatus = status;
      updateStatus();
    }
  });
  speech.setRunningCheck(() => state.running);

  function updateStatus() {
    const { speaking, listeningEnabled } = speechStatus;
    let text = '';
    if (state.running) {
      if (listeningPending) text = 'Waiting for microphone permission.';
      else if (speaking) text = 'Listening. The app is reading. Press Space to stop it and answer.';
      else if (listeningEnabled) text = 'Waiting for an answer or a command.';
      else text = 'Microphone is off. Press Retry.';
    }
    el.status.textContent = text;
  }

  function showStudentView(name) {
    el.pairView.hidden = name !== 'pair';
    el.exam.hidden = name !== 'exam';
    el.results.hidden = name !== 'results';
  }

  function current() {
    return state.questions[state.index];
  }

  function renderExam() {
    const q = current();
    const total = state.questions.length;
    el.progress.textContent = `Question ${state.index + 1} of ${total}`;
    el.question.textContent = q.text;
    el.choices.replaceChildren(
      ...q.choices.map((choice) => {
        const li = document.createElement('li');
        li.textContent = `${choice.label}) ${choice.text}`;
        return li;
      })
    );
    const answer = state.answers[state.index];
    if (!answer) {
      el.answer.textContent = 'No answer yet.';
    } else if (answer.confirmed) {
      el.answer.textContent = `Confirmed: ${answer.text}`;
    } else {
      el.answer.textContent = `Waiting for confirmation: ${answer.text}. Say confirm or change.`;
    }
    el.next.textContent = 'Next';
  }

  function announceQuestion(prefix = '') {
    const q = current();
    const total = state.questions.length;
    const answer = state.answers[state.index];
    const pack = getLangPack(state.lang);
    const parts = [];
    const add = (text, lang = state.lang) => parts.push({ text, lang });

    if (prefix) add(prefix, state.lang);
    add(pack.questionHeader(state.index + 1, total), state.lang);
    add(q.text, state.lang);
    for (const choice of q.choices) {
      add(pack.optionLabel(choice.label), state.lang);
      add(`${choice.text}.`, state.lang);
    }
    if (answer && !answer.confirmed) {
      add(pack.pendingPrompt(answer.text), state.lang);
    } else if (answer) {
      add(pack.confirmedPrompt(answer.text), state.lang);
    } else {
      add(pack.emptyPrompt, state.lang);
    }
    for (const instruction of pack.commandHelp) add(instruction, state.lang);

    renderExam();
    speech.say(parts, { lang: state.lang });
  }

  function scheduleRetry() {
    if (device.retryTimer || !device.progressDirty) return;
    const delay = device.retryDelayMs;
    device.retryDelayMs = Math.min(device.retryDelayMs * 2, 8000);
    device.retryTimer = setTimeout(() => {
      device.retryTimer = null;
      if (device.progressDirty && store.isConnected()) syncProgress();
    }, delay);
  }

  function syncProgress() {
    if (!device.examStarted || !device.code) return Promise.resolve();
    const answers = {};
    let answered = 0;
    state.answers.forEach((answer, i) => {
      if (answer && answer.confirmed) {
        answers[i] = answer.text;
        answered += 1;
      }
    });
    return store.patch(device.code, {
      status: device.submitted ? 'submitted' : 'started',
      answers,
      answered,
      current: state.index,
      startedAt: device.startedAt,
      submittedAt: device.submittedAt
    })
      .then(() => {
        device.progressDirty = false;
        device.retryDelayMs = 2000;
        clearTimeout(device.retryTimer);
        device.retryTimer = null;
      })
      .catch((err) => {
        if (err.code === 'missing' || err.code === 'unauthorized') {
          device.progressDirty = false;
          reportError(
            'Your session is no longer active on the server. Finish locally and download your answers.',
            null,
            { speakFn: (m) => speech.say(m) }
          );
          return;
        }
        device.progressDirty = true;
        if (store.isConnected()) scheduleRetry();
      });
  }

  function unconfirmedIndex() {
    return state.answers.findIndex((answer) => answer && !answer.confirmed);
  }

  function jumpToUnconfirmed(prefix) {
    const index = unconfirmedIndex();
    if (index === -1) return true;
    state.index = index;
    announceQuestion(prefix);
    return false;
  }

  function goBefore() {
    if (state.index === 0) {
      speech.say(getLangPack(state.lang).firstQuestionNotice, { lang: state.lang });
      return;
    }
    state.index -= 1;
    announceQuestion();
  }

  function nextUnansweredIndex() {
    const total = state.answers.length;
    for (let step = 1; step <= total; step += 1) {
      const index = (state.index + step) % total;
      if (!state.answers[index]) return index;
    }
    return -1;
  }

  function goNext() {
    const index = nextUnansweredIndex();
    if (index === -1) {
      speech.say(getLangPack(state.lang).allAnswered, { lang: state.lang });
      return;
    }
    state.index = index;
    announceQuestion();
  }

  function summaryText() {
    const total = state.questions.length;
    const missing = [];
    const unconfirmed = [];
    state.answers.forEach((ans, i) => {
      if (!ans) missing.push(i + 1);
      else if (!ans.confirmed) unconfirmed.push(i + 1);
    });
    const confirmedCount = total - missing.length - unconfirmed.length;
    const parts = [`You have confirmed ${confirmedCount} of ${total} questions.`];
    if (unconfirmed.length) parts.push(`Waiting confirmation on: ${unconfirmed.join(', ')}.`);
    if (missing.length) parts.push(`Unanswered questions: ${missing.join(', ')}.`);
    else if (!unconfirmed.length) parts.push('All questions are answered and confirmed.');
    return parts.join(' ');
  }

  function announceSummary() {
    speech.say(summaryText(), { lang: PROMPT_LANG });
  }

  function requestSubmit() {
    if (!state.submitPending) {
      state.submitPending = true;
      speech.say(`${summaryText()} Say submit again to send your exam, or say repeat or before to keep going.`, { lang: PROMPT_LANG });
      return;
    }
    if (!jumpToUnconfirmed('Your exam is not submitted yet, because this answer is not confirmed.')) return;
    submitExam();
  }

  function saveAnswer(rawText) {
    const resolved = resolveChoiceAnswer(rawText, current().choices);
    state.answers[state.index] = { text: resolved, confirmed: false };
    syncProgress();
    renderExam();
    speech.say(getLangPack(state.lang).savedReadback(resolved), { lang: state.lang });
  }

  function confirmAnswer() {
    const pack = getLangPack(state.lang);
    const answer = state.answers[state.index];
    if (!answer) {
      speech.say(pack.noAnswerToConfirm, { lang: state.lang });
      return;
    }
    answer.confirmed = true;
    syncProgress();
    if (state.index === state.questions.length - 1) {
      renderExam();
      speech.say(pack.confirmedLast, { lang: state.lang });
      return;
    }
    state.index += 1;
    announceQuestion(pack.confirmedPrefix);
  }

  function changeAnswer() {
    state.answers[state.index] = null;
    syncProgress();
    renderExam();
    speech.say(getLangPack(state.lang).changePrompt, { lang: state.lang });
  }

  function speakKeywords() {
    const lang = state.lang;
    speech.say(getLangPack(lang).commandHelp.map((text) => ({ text, lang })), { lang });
  }

  function handleInput(raw, source) {
    if (!state.running) return;
    const trimmed = String(raw || '').trim();
    if (trimmed) logEntry(el.log, source, trimmed);

    const escaped = stripAnswerEscape(trimmed);
    const cmd = escaped.escaped ? null : matchCommand(trimmed);

    if (!escaped.text && !cmd) {
      speech.say(getLangPack(state.lang).didNotCatch, { lang: state.lang });
      return;
    }

    if (cmd !== 'submit' && cmd !== 'next') state.submitPending = false;

    switch (cmd) {
      case 'repeat':
        announceQuestion();
        return;
      case 'before':
        goBefore();
        return;
      case 'next':
        goNext();
        return;
      case 'confirm':
        confirmAnswer();
        return;
      case 'change':
        changeAnswer();
        return;
      case 'summary':
        announceSummary();
        return;
      case 'submit':
        requestSubmit();
        return;
      case 'keywords':
        speakKeywords();
        return;
      default:
        break;
    }

    const answer = state.answers[state.index];
    if (answer && !answer.confirmed) {
      speech.say(getLangPack(state.lang).confirmReminder(answer.text), { lang: state.lang });
      return;
    }
    saveAnswer(escaped.text);
  }

  function renderResults(summary) {
    el.summary.textContent = summary;
    el.resultList.replaceChildren(
      ...state.questions.map((q, i) => {
        const answer = state.answers[i];
        const li = document.createElement('li');
        const heading = document.createElement('p');
        heading.className = 'result-question';
        heading.textContent = `Question ${i + 1}: ${q.text}`;
        const text = document.createElement('p');
        text.textContent = !answer
          ? 'Answer: (no answer)'
          : `Answer: ${answer.text}${answer.confirmed ? '' : ' (not confirmed)'}`;
        li.append(heading, text);
        return li;
      })
    );
  }

  function buildAnswerText() {
    const total = state.questions.length;
    const answered = state.answers.filter(Boolean).length;
    const studentName = device.latest && device.latest.student ? device.latest.student : 'Student';
    const lines = [
      'VoiceExam answers',
      `Student: ${studentName}`,
      `Exported: ${new Date().toLocaleString()}`,
      `Answered: ${answered} of ${total}`,
      ''
    ];
    state.questions.forEach((q, i) => {
      const answer = state.answers[i];
      lines.push(`Question ${i + 1}: ${q.text}`);
      for (const choice of q.choices) {
        lines.push(`  ${choice.label}) ${choice.text}`);
      }
      lines.push(
        !answer
          ? 'Answer: (no answer)'
          : `Answer: ${answer.text}${answer.confirmed ? '' : ' (NOT CONFIRMED)'}`
      );
      lines.push('');
    });
    return lines.join('\n');
  }

  function downloadAnswers() {
    const url = URL.createObjectURL(new Blob([buildAnswerText()], { type: 'text/plain' }));
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const slug = (device.latest && device.latest.student ? device.latest.student : 'student')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const link = document.createElement('a');
    link.href = url;
    link.download = `voiceexam-answers-${slug}-${stamp}.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function submitExam() {
    state.running = false;
    listeningRequest += 1;
    listeningPending = false;
    speech.stopListening();
    const total = state.questions.length;
    const answered = state.answers.filter(Boolean).length;
    const missing = total - answered;
    let summary = `You answered ${answered} of ${total} questions.`;
    if (missing) {
      summary += ` ${missing} ${missing === 1 ? 'question has' : 'questions have'} no answer.`;
    }

    device.submitted = true;
    device.submittedAt = Date.now();
    syncProgress();
    renderResults(summary);
    showStudentView('results');
    el.resultsTitle.focus();
    speech.say(
      `Exam submitted. ${summary} Your answers are on screen, and you can select Download answers to save a text file.`,
      { resume: false, lang: PROMPT_LANG }
    );
  }

  function turnListeningOff() {
    listeningRequest += 1;
    listeningPending = false;
    speech.stopListening();
  }

  function toggleListening() {
    if (!state.running) return Promise.resolve();
    if (listeningPending || speech.isListeningEnabled()) {
      turnListeningOff();
      return Promise.resolve();
    }
    return turnListeningOn();
  }

  async function turnListeningOn({ interrupt = true } = {}) {
    if (!SpeechRecognitionCtor) {
      reportError('Speech recognition is unavailable. Use Google Chrome on a laptop; buttons and typing still work.', null, {
        speakFn: (m) => speech.say(m, { resume: false })
      });
      return;
    }
    const request = ++listeningRequest;
    if (!microphoneReady) {
      if (interrupt) speech.cancelSpeech();
      listeningPending = true;
      updateStatus();
      const ok = await speech.checkMicrophone(toggleListening, {
        isCurrent: () => request === listeningRequest && state.running
      });
      if (request !== listeningRequest || !state.running) return;
      listeningPending = false;
      if (!ok) {
        updateStatus();
        return;
      }
      microphoneReady = true;
      clearError();
    }
    speech.setupRecognition(state.lang);
    speech.enableListening({ interrupt });
  }

  function beginExam(session) {
    clearError();
    const lang = session.lang || PROMPT_LANG;

    const restoredAnswers = session.questions.map((_, idx) => (
      session.answers && session.answers[idx]
        ? { text: session.answers[idx], confirmed: true }
        : null
    ));
    const startIdx = Number.isInteger(session.current) && session.current < session.questions.length
      ? session.current
      : 0;

    Object.assign(state, {
      questions: session.questions,
      answers: restoredAnswers,
      index: startIdx,
      running: true,
      lang,
      submitPending: false
    });
    device.startedAt = session.startedAt || Date.now();
    el.log.replaceChildren();
    showStudentView('exam');
    syncProgress();

    const count = state.questions.length;
    const intro = session.status === 'started'
      ? 'Session restored. Continuing your exam.'
      : `Welcome to your exam. It has ${count} ${count === 1 ? 'question' : 'questions'}.`;
    announceQuestion(`${intro} ${getLangPack(state.lang).audioAdvice}`);
    // Listening opens as soon as the guide ends, or right away if the microphone is already allowed.
    turnListeningOn({ interrupt: false });
  }

  function restoreSubmitted(session) {
    state.questions = session.questions || [];
    state.answers = state.questions.map((_, idx) => (
      session.answers && session.answers[idx]
        ? { text: session.answers[idx], confirmed: true }
        : null
    ));
    state.running = false;
    device.examStarted = true;
    device.submitted = true;
    const answered = state.answers.filter(Boolean).length;
    renderResults(`You answered ${answered} of ${state.questions.length} questions.`);
    showStudentView('results');
  }

  function handleDeviceSession(session) {
    if (!session) {
      if (!device.lostSession) {
        device.lostSession = true;
        clearSavedSession();
        const msg = state.running
          ? 'Your session was removed or the server restarted. Finish locally and download your answers, or start over with a new code.'
          : 'This pairing code is no longer active on the server. Start over or reload for a new code.';
        reportError(msg, state.running ? null : createPairingSession, {
          speakFn: (m) => speech.say(m)
        });
      }
      return;
    }
    if (session.status === 'paired' && !device.announcedPair) {
      device.announcedPair = true;
      const message = `Welcome, ${session.student}. You are paired with ${session.prof}. Waiting for the exam.`;
      el.pairStatus.textContent = message;
      speech.say(message);
    }
    if ((session.status === 'ready' || session.status === 'started') && !device.examStarted) {
      device.examStarted = true;
      beginExam(session);
    }
    if (session.status === 'submitted' && !device.examStarted) {
      restoreSubmitted(session);
    }
  }

  function onDeviceSession(session) {
    device.latest = session;
    handleDeviceSession(session);
  }

  async function reserveCode() {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      const code = generatePairingCode();
      try {
        const result = await store.create(code);
        saveSessionRef(code, result.studentToken);
        return code;
      } catch (err) {
        if (err.code !== 'exists') throw err;
      }
    }
    throw new Error('No free pairing code was found. Press Retry.');
  }

  async function createPairingSession() {
    device.creating = true;
    device.lostSession = false;
    el.newCode.disabled = true;
    el.pairCode.textContent = 'Starting...';
    el.pairStatus.textContent = '';

    try {
      const saved = loadSavedSession();
      if (saved) {
        store.setStudentToken(saved.studentToken);
        const existing = await store.get(saved.code).catch(() => null);
        if (existing) {
          device.code = saved.code;
          device.latest = existing;
          el.pairCode.textContent = saved.code;
          el.pairStatus.textContent = existing.status === 'waiting'
            ? 'Waiting for your examiner to pair with this device.'
            : `Restored session for ${existing.student || saved.code}.`;
          if (device.unwatch) device.unwatch();
          device.unwatch = store.watch(saved.code, onDeviceSession);
          if (existing.status !== 'waiting') handleDeviceSession(existing);
          return;
        }
        clearSavedSession();
        store.setStudentToken(null);
      }

      const code = await reserveCode();
      device.code = code;
      el.pairCode.textContent = code;
      el.pairStatus.textContent = 'Waiting for your examiner to pair with this device.';
      if (device.unwatch) device.unwatch();
      device.unwatch = store.watch(code, onDeviceSession);
    } catch (err) {
      reportError(`Could not create a pairing code. ${err.message}`, createPairingSession, {
        speakFn: (m) => speech.say(m, { resume: false })
      });
    } finally {
      device.creating = false;
      el.newCode.disabled = false;
    }
  }

  function reinitializePairing() {
    if (device.creating) return;
    speech.cancelSpeech();
    clearError();
    clearSavedSession();
    store.setStudentToken(null);
    if (device.unwatch) {
      device.unwatch();
      device.unwatch = null;
    }
    Object.assign(device, {
      code: null,
      latest: null,
      examStarted: false,
      announcedPair: false,
      submitted: false,
      submittedAt: null,
      startedAt: null,
      lostSession: false,
      progressDirty: false
    });
    showStudentView('pair');
    createPairingSession();
  }

  function resetDevice() {
    clearSavedSession();
    location.reload();
  }

  function bindEvents() {
    const unlockOnce = () => speech.unlock();
    document.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    document.addEventListener('keydown', unlockOnce, { once: true, passive: true });
    el.newCode.addEventListener('click', reinitializePairing);
    el.before.addEventListener('click', () => handleInput('before', 'Button'));
    el.next.addEventListener('click', () => handleInput('next', 'Button'));
    el.confirm.addEventListener('click', () => handleInput('confirm', 'Button'));
    el.change.addEventListener('click', () => handleInput('change', 'Button'));
    if (el.summaryBtn) el.summaryBtn.addEventListener('click', () => handleInput('summary', 'Button'));
    if (el.keywords) el.keywords.addEventListener('click', () => handleInput('keywords', 'Button'));
    el.submit.addEventListener('click', () => handleInput('submit', 'Button'));
    el.typedForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = el.typedInput.value.trim();
      if (!value) return;
      el.typedInput.value = '';
      handleInput(value, 'Typed');
    });
    el.download.addEventListener('click', downloadAnswers);
    el.restart.addEventListener('click', resetDevice);

    const isTextField = (target) => Boolean(target && target.closest
      && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));

    // Space and Escape only interrupt speech: they stop the app talking and open the microphone right away.
    const stopSpeechAndListen = () => {
      if (listeningPending) speech.cancelSpeech();
      else turnListeningOn();
    };

    document.addEventListener('keydown', (event) => {
      if (event.key === ' ' && state.running && !isTextField(event.target)
          && !event.altKey && !event.ctrlKey && !event.metaKey) {
        // Space never scrolls the page or activates a focused button during the exam.
        event.preventDefault();
        if (speech.isSpeaking() && !event.repeat && !event.shiftKey) stopSpeechAndListen();
        return;
      }
      if (event.key === 'Escape' && state.running && speech.isSpeaking()) {
        stopSpeechAndListen();
      }
    });
    // Stops a focused button (e.g. Confirm) from also activating on Space.
    document.addEventListener('keyup', (event) => {
      if (event.key === ' ' && state.running && !isTextField(event.target)) event.preventDefault();
    });

    window.addEventListener('beforeunload', (event) => {
      if (state.running) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  return {
    init() {
      bindEvents();
      showStudentView('pair');
      createPairingSession();
      el.pairTitle.focus();
    },
    onReconnect() {
      if (device.progressDirty) syncProgress();
    }
  };
}
