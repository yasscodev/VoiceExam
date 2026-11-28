(() => {
  'use strict';

  const PROMPT_LANG = 'en-US';
  const MAX_LOG_ENTRIES = 40;
  const MAX_CODE_ATTEMPTS = 20;
  const EXAMINER_NAME = 'Prof. Samira Alaoui';
  // 32 symbols with no I, O, 0 or 1. Each byte is masked with & 31, so every symbol is equally likely.
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
  const QUESTION_RE = /^(?:question\s*)?(\d+)\s*[.):]\s*(.*)$/i;
  const CHOICE_RE = /^\(?([A-Ea-e])(?:\)\s*|\.\s+)(.+)$/;

  const ROSTER = [
    { name: 'Computer Science 101', students: ['Amina Haddad', 'Youssef Benali', 'Lina Mansouri', 'Omar Tazi'] },
    { name: 'Biology 200', students: ['Sara El Idrissi', 'Karim Lahlou', 'Nour Berrada'] }
  ];

  const SAMPLE_EXAM = `1. What is the capital of Morocco?
A) Casablanca
B) Rabat
C) Marrakesh
D) Fez

2. Which planet is closest to the Sun?
A) Venus
B) Mercury
C) Earth
D) Mars

3. In one sentence, why is the sky blue?`;

  const RECOGNITION_ERRORS = {
    'not-allowed': 'Microphone access is blocked. Allow the microphone for this site in Chrome, then press Retry.',
    'service-not-allowed': 'Microphone access is blocked. Allow the microphone for this site in Chrome, then press Retry.',
    'audio-capture': 'No microphone was found. Connect a microphone, then press Retry.',
    'network': 'Speech recognition could not reach its online service. Check your internet connection, then press Retry.'
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    compat: $('compat'),
    connection: $('connection'),
    error: $('error'),
    errorText: $('error-text'),
    retry: $('btn-retry'),
    examinerButton: $('btn-examiner'),
    studentRoot: $('student-root'),
    gate: $('gate'),
    gateStart: $('gate-start'),
    pairView: $('pair-view'),
    pairCode: $('pair-code'),
    pairStatus: $('pair-status'),
    exam: $('exam-view'),
    progress: $('progress'),
    question: $('question'),
    choices: $('choices'),
    answer: $('answer'),
    status: $('status'),
    repeat: $('btn-repeat'),
    before: $('btn-before'),
    after: $('btn-after'),
    confirm: $('btn-confirm'),
    change: $('btn-change'),
    submit: $('btn-submit'),
    typedForm: $('typed-form'),
    typedInput: $('typed-input'),
    interim: $('interim'),
    log: $('log'),
    results: $('results-view'),
    resultsTitle: $('results-title'),
    summary: $('summary'),
    grade: $('grade'),
    resultList: $('results'),
    download: $('btn-download'),
    restart: $('btn-restart'),
    examinerLogin: $('examiner-login'),
    loginTitle: $('login-title'),
    btnMicrosoft: $('btn-microsoft'),
    btnBackStudent: $('btn-back-student'),
    examinerApp: $('examiner-app'),
    profName: $('prof-name'),
    navClasses: $('nav-classes'),
    navUpload: $('nav-upload'),
    navMonitor: $('nav-monitor'),
    signOut: $('btn-signout'),
    exMessage: $('ex-message'),
    exClasses: $('ex-classes'),
    classList: $('class-list'),
    exStudents: $('ex-students'),
    studentsTitle: $('students-title'),
    btnBackClasses: $('btn-back-classes'),
    studentList: $('student-list'),
    exPair: $('ex-pair'),
    linkTitle: $('link-title'),
    pairForm: $('pair-form'),
    pairInput: $('pair-input'),
    pairError: $('pair-error'),
    btnBackStudents: $('btn-back-students'),
    exUpload: $('ex-upload'),
    examFile: $('exam-file'),
    examInput: $('exam-input'),
    examLang: $('exam-lang'),
    preview: $('preview'),
    sample: $('btn-sample'),
    send: $('btn-send'),
    exMonitor: $('ex-monitor'),
    monitorEmpty: $('monitor-empty'),
    cards: $('cards')
  };

  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ttsSupported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

  const state = { questions: [], answers: [], index: 0, running: false, lang: PROMPT_LANG, submitPending: false };
  const device = {
    code: null,
    latest: null,
    creating: false,
    announcedCode: false,
    started: false,
    examStarted: false,
    announcedPair: false,
    submitted: false,
    submittedAt: null,
    startedAt: null,
    lostSession: false,
    lastGradedAt: null,
    progressDirty: false
  };
  const examiner = {
    cls: null,
    student: null,
    sessions: new Map(),
    cards: new Map(),
    studentButtons: new Map(),
    unwatch: null
  };
  let recognition = null;
  let wantListening = false;
  let speaking = false;
  let speechToken = 0;
  let retryAction = null;

  function parseExam(source) {
    const lines = source.split(/\r?\n/).map((line) => line.trim());
    const questions = [];
    let current = null;

    for (const line of lines) {
      if (!line) {
        current = null;
        continue;
      }
      const choice = CHOICE_RE.exec(line);
      const numbered = QUESTION_RE.exec(line);
      if (choice && current) {
        current.choices.push({ label: choice[1].toUpperCase(), text: choice[2].trim() });
      } else if (!current || numbered) {
        current = { text: numbered ? numbered[2].trim() : line, choices: [] };
        questions.push(current);
      } else if (current.choices.length) {
        const last = current.choices[current.choices.length - 1];
        last.text += ` ${line}`;
      } else {
        current.text += ` ${line}`;
      }
    }

    return questions
      .map((q) => ({ text: q.text.trim(), choices: q.choices }))
      .filter((q) => q.text)
      .map((q, i) => ({ number: i + 1, ...q }));
  }

  function normalize(text) {
    return text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^please /, '')
      .replace(/ please$/, '');
  }

  function generatePairingCode() {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => CODE_ALPHABET[byte & 31]).join('');
  }

  // `message` is a string or an array of { text, lang } parts that are spoken in order.
  function say(message, { resume = true, lang = PROMPT_LANG } = {}) {
    const parts = (Array.isArray(message) ? message : [{ text: message, lang }]).filter((part) => part.text);
    const spoken = parts.map((part) => part.text).join(' ');
    const token = ++speechToken;
    stopListening();
    logEntry('App', spoken);
    speaking = true;
    updateStatus();

    let finished = false;
    const done = () => {
      if (finished || token !== speechToken) return;
      finished = true;
      clearTimeout(watchdog);
      speaking = false;
      if (resume && state.running) startListening();
      else updateStatus();
    };
    // Some browsers never fire onend for speech; this keeps the flow moving.
    const watchdog = setTimeout(done, 3000 + spoken.length * 100);

    if (!ttsSupported || !parts.length) {
      done();
      return;
    }
    speechSynthesis.cancel();
    parts.forEach((part, i) => {
      const utterance = new SpeechSynthesisUtterance(part.text);
      utterance.lang = part.lang;
      utterance.rate = 0.95;
      if (i === parts.length - 1) {
        utterance.onend = done;
        utterance.onerror = done;
      }
      speechSynthesis.speak(utterance);
    });
  }

  function createRecognition() {
    const r = new SpeechRecognitionCtor();
    r.lang = PROMPT_LANG;
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = onRecognitionResult;
    r.onerror = onRecognitionError;
    r.onend = onRecognitionEnd;
    return r;
  }

  function startListening() {
    if (!recognition || !state.running) return;
    wantListening = true;
    if (!speaking) {
      try {
        recognition.start();
      } catch (_) {
        // Already listening, or still stopping; onend restarts it.
      }
    }
    updateStatus();
  }

  function stopListening() {
    wantListening = false;
    if (recognition) {
      try { recognition.abort(); } catch (_) { /* not running */ }
    }
    updateStatus();
  }

  function onRecognitionResult(event) {
    let finalText = '';
    let interimText = '';
    let sawFinal = false;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) {
        sawFinal = true;
        finalText += result[0].transcript;
      } else {
        interimText += result[0].transcript;
      }
    }
    el.interim.textContent = interimText ? `Hearing: ${interimText}` : '';
    if (!sawFinal) return;

    wantListening = false;
    handleInput(finalText, 'Heard');
  }

  function onRecognitionError(event) {
    if (event.error === 'no-speech' || event.error === 'aborted') return;
    wantListening = false;
    reportError(
      RECOGNITION_ERRORS[event.error] || `Speech recognition stopped with the error ${event.error}. Press Retry.`,
      startListening
    );
  }

  function onRecognitionEnd() {
    el.interim.textContent = '';
    if (wantListening) {
      setTimeout(() => {
        if (wantListening && state.running) startListening();
      }, 300);
    }
    updateStatus();
  }

  function updateStatus() {
    let text = '';
    if (state.running) {
      if (speaking) text = 'Speaking. Please wait.';
      else if (wantListening) text = 'Listening. Say your answer, or say repeat, before, or after.';
      else text = 'Voice input is off. Use the buttons or type below.';
    }
    el.status.textContent = text;
  }

  function reportError(message, onRetry = null, { speak = true } = {}) {
    el.errorText.textContent = message;
    el.error.hidden = false;
    retryAction = onRetry;
    el.retry.hidden = !onRetry;
    if (speak) say(message, { resume: false });
  }

  function clearError() {
    el.error.hidden = true;
    el.retry.hidden = true;
    retryAction = null;
  }

  function microphoneErrorMessage(err) {
    switch (err && err.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'Microphone access was denied. Click the camera or microphone icon in the address bar, allow the microphone, then press Retry.';
      case 'NotFoundError':
        return 'No microphone was found. Connect a microphone, then press Retry.';
      case 'NotReadableError':
        return 'The microphone is being used by another app. Close that app, then press Retry.';
      default:
        return `The microphone could not be opened: ${err && err.message ? err.message : err}. Press Retry.`;
    }
  }

  async function checkMicrophone(onRetry, { speak = true } = {}) {
    if (!window.isSecureContext) {
      reportError('Voice input needs a secure address. Open this app at http://localhost:3000 on the laptop, or serve it over https. The buttons and text box still work.', null, { speak });
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      reportError('This browser cannot use the microphone. Use Google Chrome on a laptop.', onRetry, { speak });
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      return true;
    } catch (err) {
      reportError(microphoneErrorMessage(err), onRetry, { speak });
      return false;
    }
  }

  function current() {
    return state.questions[state.index];
  }

  function announceQuestion(prefix = '') {
    const q = current();
    const total = state.questions.length;
    const answer = state.answers[state.index];
    const parts = [];
    const add = (text, lang = PROMPT_LANG) => parts.push({ text, lang });
    if (prefix) add(prefix);
    add(`Question ${state.index + 1} of ${total}.`);
    add(q.text, state.lang);
    for (const choice of q.choices) {
      add(`Option ${choice.label}.`);
      add(`${choice.text}.`, state.lang);
    }
    if (answer && !answer.confirmed) {
      add(`Your answer is ${answer.text}. Say confirm to keep it, or change to answer again.`);
    } else if (answer) {
      add(`Your confirmed answer is ${answer.text}. Say a new answer to replace it, or say after to move on.`);
    } else {
      add('Say your answer, or say repeat, before, or after.');
    }
    renderExam();
    say(parts);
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
    el.after.textContent = state.index === total - 1 ? 'After (finish exam)' : 'After';
  }

  function handleInput(raw, source) {
    if (!state.running) return;
    const text = raw.trim();
    if (text) logEntry(source, text);

    const cmd = normalize(raw);
    if (!cmd) {
      say('Sorry, I did not catch that. Please try again.');
      return;
    }
    if (cmd !== 'submit') state.submitPending = false;

    switch (cmd) {
      case 'repeat':
        announceQuestion();
        return;
      case 'before':
        goBefore();
        return;
      case 'after':
        goAfter();
        return;
      case 'confirm':
        confirmAnswer();
        return;
      case 'change':
        changeAnswer();
        return;
      case 'submit':
        requestSubmit();
        return;
    }

    const answer = state.answers[state.index];
    if (answer && !answer.confirmed) {
      say('Please say confirm to keep your answer, or change to answer again.');
      return;
    }
    saveAnswer(text);
  }

  function unconfirmedIndex() {
    return state.answers.findIndex((answer) => answer && !answer.confirmed);
  }

  // Jumps to the first unconfirmed answer and returns true when there is none.
  function jumpToUnconfirmed(prefix) {
    const index = unconfirmedIndex();
    if (index === -1) return true;
    state.index = index;
    announceQuestion(prefix);
    return false;
  }

  function goBefore() {
    if (state.index === 0) {
      say('You are already on the first question. Say after to go to the next question.');
      return;
    }
    state.index--;
    announceQuestion();
  }

  function goAfter() {
    if (state.index === state.questions.length - 1) {
      if (jumpToUnconfirmed('Before you finish,')) submitExam();
      return;
    }
    state.index++;
    announceQuestion();
  }

  function requestSubmit() {
    if (!jumpToUnconfirmed('Before you submit,')) return;
    if (!state.submitPending) {
      state.submitPending = true;
      const missing = state.answers.filter((answer) => !answer).length;
      const warning = missing
        ? `${missing} ${missing === 1 ? 'question has' : 'questions have'} no answer. `
        : '';
      say(`${warning}Say submit again to send your exam, or say repeat to keep going.`);
      return;
    }
    submitExam();
  }

  function saveAnswer(text) {
    state.answers[state.index] = { text, confirmed: false };
    syncProgress();
    renderExam();
    say(`You answered: ${text}. Say confirm to keep this answer, or change to answer again.`);
  }

  function confirmAnswer() {
    const answer = state.answers[state.index];
    if (!answer) {
      say('There is no answer to confirm yet. Please say your answer.');
      return;
    }
    answer.confirmed = true;
    syncProgress();
    if (state.index === state.questions.length - 1) {
      renderExam();
      say('Answer confirmed. This is the last question. Say submit or after to finish the exam, or before to go back.');
      return;
    }
    state.index++;
    announceQuestion('Answer confirmed.');
  }

  function changeAnswer() {
    state.answers[state.index] = null;
    syncProgress();
    renderExam();
    say('Okay. Please say your new answer.');
  }

  function submitExam() {
    state.running = false;
    stopListening();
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
    el.grade.textContent = 'Waiting for your examiner to grade the exam.';
    showStudentView('results');
    el.resultsTitle.focus();
    downloadAnswers();
    say(`Exam submitted. ${summary} Your answers are on screen and in a text file you can download. Your grade will be read aloud when it is ready.`, { resume: false });
  }

  function buildAnswerText() {
    const total = state.questions.length;
    const answered = state.answers.filter(Boolean).length;
    const lines = [
      'VoiceExam answers',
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
      if (!answer) {
        lines.push('Answer: (no answer)');
      } else {
        lines.push(`Answer: ${answer.text}${answer.confirmed ? '' : ' (NOT CONFIRMED)'}`);
      }
      lines.push('');
    });
    return lines.join('\n');
  }

  function downloadAnswers() {
    const url = URL.createObjectURL(new Blob([buildAnswerText()], { type: 'text/plain' }));
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const link = document.createElement('a');
    link.href = url;
    link.download = `voiceexam-answers-${stamp}.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
        if (!answer) {
          text.textContent = 'Answer: (no answer)';
        } else {
          text.textContent = `Answer: ${answer.text}${answer.confirmed ? '' : ' (not confirmed)'}`;
        }
        li.append(heading, text);
        return li;
      })
    );
  }

  function showStudentView(name) {
    el.pairView.hidden = name !== 'pair';
    el.exam.hidden = name !== 'exam';
    el.results.hidden = name !== 'results';
  }

  // ----- Student device -----

  function unlockSpeech() {
    // Speaking inside the click that starts the page lets later prompts play.
    if (ttsSupported) speechSynthesis.speak(new SpeechSynthesisUtterance(' '));
  }

  function startDevice() {
    if (device.started) return;
    device.started = true;
    el.gate.hidden = true;
    unlockSpeech();
    if (device.code) {
      if (device.latest && device.latest.status !== 'waiting') handleDeviceSession(device.latest);
      else announcePairingCode();
    } else if (!device.creating) {
      createPairingSession();
    }
  }

  async function reserveCode() {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      const code = generatePairingCode();
      try {
        await VoiceExamStore.set(code, {
          status: 'waiting',
          student: null,
          cls: null,
          prof: null,
          questions: [],
          lang: PROMPT_LANG,
          answers: {},
          answered: 0,
          current: 0,
          grade: null,
          feedback: ''
        }, { ifAbsent: true });
        return code;
      } catch (err) {
        if (err.code !== 'exists') throw err;
      }
    }
    throw new Error('No free pairing code was found. Press Retry.');
  }

  // Runs on load so the code is on screen behind the gate; it is spoken once the gate is tapped.
  async function createPairingSession() {
    device.creating = true;
    el.pairCode.textContent = 'Starting...';
    el.pairStatus.textContent = '';
    try {
      const code = await reserveCode();
      device.code = code;
      el.pairCode.textContent = code;
      el.pairStatus.textContent = 'Waiting for your examiner to pair with this device.';
      VoiceExamStore.watch(code, onDeviceSession);
      if (device.started) announcePairingCode();
    } catch (err) {
      reportError(`Could not create a pairing code. ${err.message}`, createPairingSession);
    } finally {
      device.creating = false;
    }
  }

  function announcePairingCode() {
    if (device.announcedCode) return;
    device.announcedCode = true;
    const spelled = device.code.split('').join(', ');
    say([
      { text: `Your pairing code is ${spelled}.` },
      { text: `Again, ${spelled}.` },
      { text: 'Your examiner enters this code on their device to pair with you.' }
    ]);
  }

  function onDeviceSession(session) {
    device.latest = session;
    if (device.started) handleDeviceSession(session);
  }

  function handleDeviceSession(session) {
    if (!session) {
      if (!device.lostSession) {
        device.lostSession = true;
        reportError('The server no longer has your pairing session. Reload this page to get a new code.');
      }
      return;
    }
    if (session.status === 'paired' && !device.announcedPair) {
      device.announcedPair = true;
      const message = `Paired with ${session.student}. Waiting for the exam.`;
      el.pairStatus.textContent = message;
      say(message);
    }
    if (session.status === 'ready' && !device.examStarted) {
      device.examStarted = true;
      beginExam(session);
    }
    if (session.status === 'graded' && session.gradedAt && session.gradedAt !== device.lastGradedAt) {
      device.lastGradedAt = session.gradedAt;
      showGrade(session);
    }
  }

  function setupRecognition(lang) {
    if (!recognition) recognition = createRecognition();
    recognition.lang = lang;
  }

  async function retryMicrophone() {
    const ok = await checkMicrophone(retryMicrophone);
    if (ok) {
      setupRecognition(state.lang);
      startListening();
    }
  }

  async function beginExam(session) {
    clearError();
    const lang = session.lang || PROMPT_LANG;
    // A failed microphone check never blocks the exam: the buttons and text box still work.
    let micNote = '';
    if (SpeechRecognitionCtor) {
      const micOk = await checkMicrophone(retryMicrophone, { speak: false });
      if (micOk) setupRecognition(lang);
      else micNote = `${el.errorText.textContent} `;
    }
    Object.assign(state, {
      questions: session.questions,
      answers: session.questions.map(() => null),
      index: 0,
      running: true,
      lang,
      submitPending: false
    });
    device.startedAt = Date.now();
    el.log.replaceChildren();
    showStudentView('exam');
    el.question.focus();
    syncProgress();
    const count = state.questions.length;
    announceQuestion(`${micNote}Welcome to your exam. It has ${count} ${count === 1 ? 'question' : 'questions'}.`);
  }

  // Sends the whole progress snapshot. Confirmed answers only, so the examiner never sees unconfirmed text.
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
    return VoiceExamStore.patch(device.code, {
      status: device.submitted ? 'submitted' : 'started',
      answers,
      answered,
      current: state.index,
      startedAt: device.startedAt,
      submittedAt: device.submittedAt
    })
      .then(() => {
        device.progressDirty = false;
      })
      .catch((err) => {
        if (err.code === 'missing') {
          reportError('The server no longer has your pairing session. Your answers may not have reached your examiner.');
          return;
        }
        device.progressDirty = true;
      });
  }

  function showGrade(session) {
    const comment = session.feedback ? ` Comment: ${session.feedback}.` : '';
    const text = `Your grade is ${session.grade} out of 20.${comment}`;
    el.grade.textContent = text;
    say(`Your exam has been graded. ${text}`, { resume: false });
  }

  // ----- Examiner mode -----

  function showPanel(name) {
    el.studentRoot.hidden = name !== 'student';
    el.examinerLogin.hidden = name !== 'login';
    el.examinerApp.hidden = name !== 'examiner';
    el.examinerButton.hidden = name !== 'student';
    // The gate sits over the whole page, so it must not cover the examiner panels.
    el.gate.hidden = name !== 'student' || device.started;
  }

  function signIn() {
    examiner.sessions.clear();
    examiner.cards.clear();
    el.cards.replaceChildren();
    el.profName.textContent = `Signed in as ${EXAMINER_NAME} (demo account)`;
    el.monitorEmpty.textContent = 'No students are paired yet. Use Pair students to link a device.';
    renderClasses();
    showPanel('examiner');
    showExaminerSection('classes');
    examiner.unwatch = VoiceExamStore.watch(null, onExaminerSession);
  }

  function signOut() {
    if (examiner.unwatch) examiner.unwatch();
    examiner.unwatch = null;
    examiner.cls = null;
    examiner.student = null;
    showPanel('student');
    el.examinerButton.focus();
  }

  function showExaminerSection(name) {
    const sections = {
      classes: el.exClasses,
      students: el.exStudents,
      pair: el.exPair,
      upload: el.exUpload,
      monitor: el.exMonitor
    };
    for (const [key, section] of Object.entries(sections)) {
      section.hidden = key !== name;
    }
    el.exMessage.hidden = true;
    el.navClasses.className = ['classes', 'students', 'pair'].includes(name) ? '' : 'secondary';
    el.navUpload.className = name === 'upload' ? '' : 'secondary';
    el.navMonitor.className = name === 'monitor' ? '' : 'secondary';
    if (name === 'students') renderStudents();
    if (name === 'upload') renderSendButton();
    sections[name].querySelector('h2').focus();
  }

  function showMessage(text, isError = false) {
    el.exMessage.textContent = text;
    el.exMessage.className = isError ? 'banner error' : 'banner';
    el.exMessage.hidden = false;
  }

  function showPairError(text) {
    el.pairError.textContent = text;
    el.pairError.hidden = false;
  }

  function hidePairError() {
    el.pairError.hidden = true;
  }

  function renderClasses() {
    el.classList.replaceChildren(
      ...ROSTER.map((cls) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `${cls.name} (${cls.students.length} students)`;
        button.addEventListener('click', () => {
          examiner.cls = cls.name;
          showExaminerSection('students');
        });
        return button;
      })
    );
  }

  function renderStudents() {
    const cls = ROSTER.find((c) => c.name === examiner.cls);
    el.studentsTitle.textContent = `Choose a student in ${cls.name}`;
    examiner.studentButtons.clear();
    el.studentList.replaceChildren(
      ...cls.students.map((name) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.addEventListener('click', () => chooseStudent(name));
        examiner.studentButtons.set(name, button);
        return button;
      })
    );
    refreshStudentButtons();
  }

  function refreshStudentButtons() {
    for (const [name, button] of examiner.studentButtons) {
      const paired = findPairing(examiner.cls, name);
      button.textContent = `${name}: ${paired ? statusText(paired) : 'Not paired'}`;
    }
  }

  function findPairing(cls, name) {
    return [...examiner.sessions.values()].find(
      (s) => s.cls === cls && s.student === name && s.status !== 'waiting'
    );
  }

  function chooseStudent(name) {
    if (findPairing(examiner.cls, name)) {
      showMessage(`${name} is already paired with a device. Choose another student.`, true);
      return;
    }
    examiner.student = name;
    el.linkTitle.textContent = `Link a device for ${name}`;
    el.pairInput.value = '';
    hidePairError();
    showExaminerSection('pair');
    el.pairInput.focus();
  }

  async function linkDevice(event) {
    event.preventDefault();
    hidePairError();
    const code = el.pairInput.value.replace(/\s+/g, '').toUpperCase();
    const name = examiner.student;
    if (!CODE_RE.test(code)) {
      showPairError('Pairing codes have 6 letters or digits. They never contain I, O, 0 or 1. Check the code on the student\'s screen.');
      return;
    }
    try {
      const session = await VoiceExamStore.get(code);
      if (!session) {
        showPairError(`No device is showing the code ${code}. Check the code and try again.`);
        return;
      }
      if (session.status !== 'waiting') {
        const who = session.student ? ` with ${session.student}` : '';
        showPairError(`The code ${code} is already paired${who}. Ask the student to reload the page for a new code.`);
        return;
      }
      if (findPairing(examiner.cls, name)) {
        showPairError(`${name} is already paired. Choose another student.`);
        return;
      }
      await VoiceExamStore.patch(code, {
        status: 'paired',
        student: name,
        cls: examiner.cls,
        prof: EXAMINER_NAME,
        pairedAt: Date.now()
      }, { status: 'waiting' });
      el.pairInput.value = '';
      showExaminerSection('students');
      showMessage(`Paired ${name}. Their device will announce it.`);
    } catch (err) {
      showPairError(err.code === 'conflict'
        ? 'That code was just paired by another device.'
        : `Could not link the device: ${err.message}`);
    }
  }

  function statusText(session) {
    const answered = Object.keys(session.answers || {}).length;
    const total = session.questions.length;
    switch (session.status) {
      case 'paired': return 'Paired';
      case 'ready': return 'Exam sent';
      case 'started': return answered ? `In progress (${answered}/${total})` : 'Started exam';
      case 'submitted': return 'Submitted';
      case 'graded': return 'Graded';
      default: return 'Waiting';
    }
  }

  function pairedSessions() {
    return [...examiner.sessions.values()].filter(
      (s) => s.prof === EXAMINER_NAME && s.status === 'paired'
    );
  }

  function renderSendButton() {
    const count = pairedSessions().length;
    el.send.textContent = `Send exam to ${count} ${count === 1 ? 'student' : 'students'}`;
    el.send.disabled = count === 0;
  }

  async function sendExam() {
    const questions = parseExam(el.examInput.value);
    if (!questions.length) {
      showMessage('Paste or load an exam first. Separate questions with a blank line.', true);
      return;
    }
    const targets = pairedSessions();
    if (!targets.length) {
      showMessage('No paired students yet. Pair a student first.', true);
      return;
    }
    const lang = el.examLang.value;
    el.send.disabled = true;
    const results = await Promise.allSettled(targets.map((s) => VoiceExamStore.patch(
      s.code,
      { status: 'ready', questions, lang, sentAt: Date.now() },
      { status: 'paired' }
    )));
    const sent = results.filter((r) => r.status === 'fulfilled').length;
    const failed = targets.length - sent;
    showMessage(
      failed
        ? `Sent to ${sent} of ${targets.length} students. ${failed} could not be updated. Check the live monitor.`
        : `Exam sent to ${sent} ${sent === 1 ? 'student' : 'students'}.`,
      failed > 0
    );
    renderSendButton();
  }

  async function loadExamFile() {
    const file = el.examFile.files[0];
    if (!file) return;
    try {
      el.examInput.value = await file.text();
      renderPreview();
      showMessage(`Loaded ${file.name}. Check the questions below, then send the exam.`);
    } catch (err) {
      showMessage(`Could not read ${file.name}: ${err.message}`, true);
    }
  }

  function renderPreview() {
    const questions = parseExam(el.examInput.value);
    el.preview.replaceChildren(
      ...questions.map((q) => {
        const li = document.createElement('li');
        const options = q.choices.length
          ? `${q.choices.length} ${q.choices.length === 1 ? 'option' : 'options'}`
          : 'no options';
        li.textContent = `Question ${q.number}: ${q.text} (${options})`;
        return li;
      })
    );
    if (!questions.length) {
      const li = document.createElement('li');
      li.textContent = 'No questions yet. Separate questions with a blank line.';
      el.preview.append(li);
    }
  }

  function onExaminerSession(session) {
    if (!session) return;
    examiner.sessions.set(session.code, session);
    if (session.prof === EXAMINER_NAME && session.status !== 'waiting') {
      renderCard(session);
    } else if (examiner.cards.has(session.code)) {
      examiner.cards.get(session.code).root.remove();
      examiner.cards.delete(session.code);
    }
    refreshStudentButtons();
    renderSendButton();
    el.monitorEmpty.hidden = examiner.cards.size > 0;
  }

  function labeled(text, control) {
    const label = document.createElement('label');
    label.textContent = text;
    label.append(control);
    return label;
  }

  function createCard(code) {
    const root = document.createElement('article');
    root.className = 'card';
    const name = document.createElement('h3');
    const meta = document.createElement('p');
    const status = document.createElement('p');
    status.className = 'card-status';
    status.setAttribute('aria-live', 'polite');
    const grade = document.createElement('p');

    const details = document.createElement('details');
    const summary = document.createElement('summary');
    const answers = document.createElement('ol');
    answers.className = 'card-answers';
    details.append(summary, answers);

    const form = document.createElement('form');
    form.className = 'grade-form';
    const gradeInput = document.createElement('input');
    gradeInput.type = 'number';
    gradeInput.min = '0';
    gradeInput.max = '20';
    gradeInput.step = '0.5';
    const commentInput = document.createElement('textarea');
    const hint = document.createElement('p');
    hint.className = 'hint';
    const saveButton = document.createElement('button');
    saveButton.type = 'submit';
    saveButton.textContent = 'Save grade';
    const message = document.createElement('p');
    message.className = 'card-message';
    message.setAttribute('aria-live', 'polite');
    form.append(
      labeled('Grade (out of 20)', gradeInput),
      labeled('Comment for the student', commentInput),
      saveButton,
      hint,
      message
    );

    root.append(name, meta, status, grade, details, form);
    const card = {
      root,
      name,
      meta,
      status,
      grade,
      summary,
      answers,
      gradeInput,
      commentInput,
      saveButton,
      hint,
      message,
      shownGradedAt: null
    };
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      saveGrade(code, card);
    });
    return card;
  }

  function renderCard(session) {
    let card = examiner.cards.get(session.code);
    if (!card) {
      card = createCard(session.code);
      examiner.cards.set(session.code, card);
      el.cards.append(card.root);
    }
    const answers = session.answers || {};
    const total = session.questions.length;
    const answered = Object.keys(answers).length;
    const canGrade = session.status === 'submitted' || session.status === 'graded';

    card.name.textContent = session.student;
    card.meta.textContent = `Class: ${session.cls}`;
    card.status.textContent = statusText(session);
    card.grade.textContent = session.grade != null ? `Grade: ${session.grade} out of 20` : '';
    card.summary.textContent = `Answers (${answered} of ${total})`;
    card.answers.replaceChildren(
      ...session.questions.map((q, i) => {
        const li = document.createElement('li');
        const question = document.createElement('p');
        question.textContent = `Question ${i + 1}: ${q.text}`;
        const reply = document.createElement('p');
        reply.textContent = answers[i] ? `Answer: ${answers[i]}` : 'Answer: (none yet)';
        li.append(question, reply);
        return li;
      })
    );
    if ((session.gradedAt ?? null) !== card.shownGradedAt) {
      card.shownGradedAt = session.gradedAt ?? null;
      card.gradeInput.value = session.grade ?? '';
      card.commentInput.value = session.feedback || '';
    }
    card.saveButton.disabled = !canGrade;
    card.hint.textContent = canGrade ? '' : 'Grading opens when the student submits the exam.';
  }

  async function saveGrade(code, card) {
    const session = examiner.sessions.get(code);
    if (!session || !['submitted', 'graded'].includes(session.status)) {
      card.message.textContent = 'The student has not submitted the exam yet.';
      return;
    }
    const raw = card.gradeInput.value.trim();
    const grade = Number(raw);
    if (raw === '' || !Number.isFinite(grade) || grade < 0 || grade > 20) {
      card.message.textContent = 'Enter a grade from 0 to 20.';
      card.gradeInput.focus();
      return;
    }
    card.saveButton.disabled = true;
    try {
      await VoiceExamStore.patch(code, {
        status: 'graded',
        grade,
        feedback: card.commentInput.value.trim(),
        gradedAt: Date.now()
      });
      card.message.textContent = 'Grade saved. The student\'s device will read it aloud.';
    } catch (err) {
      card.message.textContent = `Could not save the grade: ${err.message}`;
    } finally {
      card.saveButton.disabled = false;
    }
  }

  // ----- Shared -----

  function logEntry(who, text) {
    const li = document.createElement('li');
    const label = document.createElement('strong');
    label.textContent = `${who}: `;
    li.append(label, document.createTextNode(text));
    el.log.prepend(li);
    while (el.log.children.length > MAX_LOG_ENTRIES) {
      el.log.lastElementChild.remove();
    }
  }

  function showCompatibility() {
    const messages = [];
    if (!ttsSupported) {
      messages.push('Spoken prompts are not supported in this browser. Use Google Chrome on a laptop.');
    }
    if (!SpeechRecognitionCtor) {
      messages.push('Voice commands are not supported in this browser. Use Google Chrome. During an exam you can still use the buttons or type commands and answers.');
    }
    if (messages.length) {
      el.compat.replaceChildren(...messages.map((m) => {
        const p = document.createElement('p');
        p.textContent = m;
        return p;
      }));
      el.compat.hidden = false;
    }
  }

  el.gateStart.addEventListener('click', startDevice);
  document.addEventListener('keydown', (event) => {
    if (el.gate.hidden || event.target.closest('.topbar')) return;
    startDevice();
  });
  el.examinerButton.addEventListener('click', () => {
    showPanel('login');
    el.loginTitle.focus();
  });
  el.btnMicrosoft.addEventListener('click', signIn);
  el.btnBackStudent.addEventListener('click', () => {
    showPanel('student');
    el.examinerButton.focus();
  });
  el.signOut.addEventListener('click', signOut);
  el.navClasses.addEventListener('click', () => showExaminerSection('classes'));
  el.navUpload.addEventListener('click', () => showExaminerSection('upload'));
  el.navMonitor.addEventListener('click', () => showExaminerSection('monitor'));
  el.btnBackClasses.addEventListener('click', () => showExaminerSection('classes'));
  el.btnBackStudents.addEventListener('click', () => showExaminerSection('students'));
  el.pairForm.addEventListener('submit', linkDevice);
  el.examInput.addEventListener('input', renderPreview);
  el.examFile.addEventListener('change', loadExamFile);
  el.sample.addEventListener('click', () => {
    el.examInput.value = SAMPLE_EXAM;
    renderPreview();
  });
  el.send.addEventListener('click', sendExam);

  el.retry.addEventListener('click', () => {
    const action = retryAction;
    clearError();
    if (action) action();
  });
  el.repeat.addEventListener('click', () => handleInput('repeat', 'Button'));
  el.before.addEventListener('click', () => handleInput('before', 'Button'));
  el.after.addEventListener('click', () => handleInput('after', 'Button'));
  el.confirm.addEventListener('click', () => handleInput('confirm', 'Button'));
  el.change.addEventListener('click', () => handleInput('change', 'Button'));
  el.submit.addEventListener('click', () => handleInput('submit', 'Button'));
  el.typedForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = el.typedInput.value.trim();
    if (!value) return;
    el.typedInput.value = '';
    handleInput(value, 'Typed');
  });
  el.download.addEventListener('click', downloadAnswers);
  el.restart.addEventListener('click', () => location.reload());
  window.addEventListener('beforeunload', (event) => {
    if (state.running) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  VoiceExamStore.onConnectionChange((connected) => {
    el.connection.hidden = connected;
    if (connected && device.progressDirty) syncProgress();
  });

  showCompatibility();
  renderPreview();
  showPanel('student');
  showStudentView('pair');
  createPairingSession();
  el.gateStart.focus();
})();
