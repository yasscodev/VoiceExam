import { CODE_RE, EXAMINER_NAME, ROSTER, SAMPLE_EXAM } from './config.js';
import { analyzeExam, parseExam } from './exam-parser.js';

function statusText(session) {
  const answered = Object.keys(session.answers || {}).length;
  const total = session.questions.length;
  switch (session.status) {
    case 'paired': return 'Paired';
    case 'ready': return 'Exam sent';
    case 'started': return answered ? `In progress (${answered}/${total})` : 'Started exam';
    case 'submitted': return 'Submitted';
    default: return 'Waiting';
  }
}

export function createExaminerController({ el, store, showPanel }) {
  const examiner = {
    signedIn: false,
    cls: null,
    student: null,
    sessions: new Map(),
    cards: new Map(),
    studentRows: new Map(),
    unwatch: null
  };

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
    if (name === 'upload') {
      showExamStep('choose');
      return;
    }
    sections[name].querySelector('h2').focus();
  }

  function setNavCollapsed(collapsed) {
    el.examinerApp.classList.toggle('nav-collapsed', collapsed);
    el.navToggle.setAttribute('aria-expanded', String(!collapsed));
    el.navToggleLabel.textContent = collapsed ? 'Expand menu' : 'Collapse menu';
  }

  const PANEL_MIN_WIDTH = 240;
  const PANEL_MAX_WIDTH = 640;

  function setPanelWidth(px) {
    const width = Math.min(PANEL_MAX_WIDTH, Math.max(PANEL_MIN_WIDTH, Math.round(px)));
    el.editorShell.style.setProperty('--panel-width', `${width}px`);
  }

  function startPanelResize(event) {
    if (event.button !== 0 || event.target.closest('button') || el.editorShell.classList.contains('side-collapsed')) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = el.editorSide.getBoundingClientRect().width;
    const onMove = (moveEvent) => setPanelWidth(startWidth + (startX - moveEvent.clientX));
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function setSideCollapsed(collapsed) {
    el.editorShell.classList.toggle('side-collapsed', collapsed);
    el.sideToggle.setAttribute('aria-expanded', String(!collapsed));
    el.sideToggleText.textContent = collapsed ? 'Show panel' : 'Hide panel';
  }

  // The preview panel is one element that moves between the editor and send steps.
  function showExamStep(step) {
    const steps = { choose: el.stepChoose, edit: el.stepEdit, send: el.stepSend };
    for (const [key, node] of Object.entries(steps)) node.hidden = key !== step;
    el.exMessage.hidden = true;
    if (step === 'edit') {
      setNavCollapsed(true);
      setSideCollapsed(false);
      el.previewSlotEdit.append(el.examPreview);
    }
    if (step === 'send') {
      el.previewSlotSend.append(el.examPreview);
      el.sendLang.textContent = el.examLang.selectedOptions[0].textContent;
      renderSendButton();
    }
    steps[step].querySelector('.step-title').focus();
  }

  function goToSend() {
    if (!analyzeExam(el.examInput.value).questions.length) {
      showMessage('No questions found yet. Separate questions with a blank line, or number them, then press Next again.', true);
      return;
    }
    showExamStep('send');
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

  function findPairing(cls, name) {
    return [...examiner.sessions.values()].find(
      (s) => s.cls === cls && s.student === name && s.status !== 'waiting'
    );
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

  function refreshStudentRows() {
    for (const [name, row] of examiner.studentRows) {
      const paired = findPairing(examiner.cls, name);
      row.selectButton.textContent = `${name}: ${paired ? statusText(paired) : 'Not paired'}`;
      row.unpairButton.hidden = !paired;
      row.unpairButton.onclick = paired ? () => unpairStudent(paired.code, name) : null;
    }
  }

  function renderStudents() {
    const cls = ROSTER.find((c) => c.name === examiner.cls);
    el.studentsTitle.textContent = `Choose a student in ${cls.name}`;
    examiner.studentRows.clear();
    el.studentList.replaceChildren(
      ...cls.students.map((name) => {
        const wrapper = document.createElement('div');
        wrapper.className = 'student-row';
        const selectButton = document.createElement('button');
        selectButton.type = 'button';
        selectButton.addEventListener('click', () => chooseStudent(name));

        const unpairButton = document.createElement('button');
        unpairButton.type = 'button';
        unpairButton.className = 'secondary';
        unpairButton.textContent = `Unpair ${name}`;
        unpairButton.hidden = true;

        wrapper.append(selectButton, unpairButton);
        examiner.studentRows.set(name, { selectButton, unpairButton });
        return wrapper;
      })
    );
    refreshStudentRows();
  }

  function chooseStudent(name) {
    if (findPairing(examiner.cls, name)) {
      showMessage(`${name} is already paired. Click "Unpair ${name}" first if they need a new device code.`, true);
      return;
    }
    examiner.student = name;
    el.linkTitle.textContent = `Link a device for ${name}`;
    el.pairInputs.forEach((input) => { input.value = ''; });
    hidePairError();
    showExaminerSection('pair');
    el.pairInputs[0].focus();
  }

  async function unpairStudent(code, name) {
    try {
      await store.unpair(code);
      examiner.sessions.delete(code);
      removeCard(code);
      refreshStudentRows();
      renderSendButton();
      el.monitorEmpty.hidden = examiner.cards.size > 0;
      showMessage(`Unpaired ${name}. You can now link a new device.`);
    } catch (err) {
      showMessage(`Could not unpair ${name}: ${err.message}`, true);
    }
  }

  async function forceSubmitStudent(code, card) {
    try {
      await store.patch(code, { status: 'submitted', submittedAt: Date.now() }, { status: 'started' });
      card.message.textContent = 'Exam marked submitted. You can now save a grade.';
    } catch (err) {
      card.message.textContent = `Could not force-submit: ${err.message}`;
    }
  }

  async function linkDevice(event) {
    event.preventDefault();
    hidePairError();
    const code = el.pairInputs.map((input) => input.value).join('').toUpperCase();
    const name = examiner.student;
    if (!CODE_RE.test(code)) {
      showPairError('Pairing codes have 6 letters or digits. They never contain I, O, 0 or 1. Check the code on the student\'s screen.');
      return;
    }
    try {
      const session = await store.get(code);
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
        showPairError(`${name} is already paired. Unpair them first to switch devices.`);
        return;
      }
      await store.patch(code, {
        status: 'paired',
        student: name,
        cls: examiner.cls,
        prof: EXAMINER_NAME
      }, { status: 'waiting' });
      el.pairInputs.forEach((input) => { input.value = ''; });
      showExaminerSection('students');
      showMessage(`Paired ${name}. Their device will announce it.`);
    } catch (err) {
      showPairError(err.code === 'conflict'
        ? 'That code was just paired by another device.'
        : `Could not link the device: ${err.message}`);
    }
  }

  function renderLineNumbers() {
    const count = el.examInput.value.split('\n').length;
    el.examGutter.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
  }

  function renderPreview() {
    const { questions, warnings } = analyzeExam(el.examInput.value);
    el.preview.replaceChildren(
      ...questions.map((q) => {
        const li = document.createElement('li');
        const title = document.createElement('strong');
        title.textContent = `Question ${q.number}: ${q.text}`;
        li.append(title);
        if (q.choices.length) {
          const choices = document.createElement('ul');
          choices.append(...q.choices.map((choice) => {
            const item = document.createElement('li');
            item.textContent = `${choice.label}) ${choice.text}`;
            return item;
          }));
          li.append(choices);
        } else {
          li.append(' (no answer choices)');
        }
        return li;
      })
    );
    el.previewSummary.textContent = questions.length
      ? `${questions.length} ${questions.length === 1 ? 'question' : 'questions'} found.`
      : 'No questions yet. Separate questions with a blank line, or number them.';

    const notes = warnings.map((warning) => {
      const p = document.createElement('p');
      p.textContent = warning;
      return p;
    });
    if (notes.length) {
      const heading = document.createElement('strong');
      heading.textContent = 'Check these before sending:';
      notes.unshift(heading);
    }
    el.previewWarnings.hidden = !notes.length;
    el.previewWarnings.replaceChildren(...notes);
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
    const results = await Promise.allSettled(targets.map((s) => store.patch(
      s.code,
      { status: 'ready', questions, lang },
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
    const replacing = el.examInput.value.trim() !== '';
    try {
      el.examInput.value = await file.text();
      el.examFile.value = '';
      renderLineNumbers();
      renderPreview();
      showExamStep('edit');
      showMessage(`Loaded ${file.name}${replacing ? ', replacing the earlier editor text' : ''}. Check the questions, then press Next.`);
    } catch (err) {
      showMessage(`Could not read ${file.name}: ${err.message}`, true);
    }
  }

  function removeCard(code) {
    if (examiner.cards.has(code)) {
      examiner.cards.get(code).root.remove();
      examiner.cards.delete(code);
    }
  }

  function createCard(code) {
    const root = document.createElement('article');
    root.className = 'card';
    const name = document.createElement('h3');
    const meta = document.createElement('p');
    const status = document.createElement('p');
    status.className = 'card-status';
    status.setAttribute('aria-live', 'polite');

    const details = document.createElement('details');
    const summary = document.createElement('summary');
    const answers = document.createElement('ol');
    answers.className = 'card-answers';
    details.append(summary, answers);

    const cardActions = document.createElement('div');
    cardActions.className = 'controls';
    const forceSubmitButton = document.createElement('button');
    forceSubmitButton.type = 'button';
    forceSubmitButton.className = 'secondary';
    forceSubmitButton.textContent = 'Mark submitted';
    const unpairButton = document.createElement('button');
    unpairButton.type = 'button';
    unpairButton.className = 'secondary';
    unpairButton.textContent = 'Unpair device';
    cardActions.append(forceSubmitButton, unpairButton);

    const message = document.createElement('p');
    message.className = 'card-message';
    message.setAttribute('aria-live', 'polite');

    root.append(name, meta, status, details, cardActions, message);
    const card = {
      root,
      name,
      meta,
      status,
      summary,
      answers,
      forceSubmitButton,
      unpairButton,
      message
    };
    forceSubmitButton.addEventListener('click', () => forceSubmitStudent(code, card));
    unpairButton.addEventListener('click', () => {
      const s = examiner.sessions.get(code);
      unpairStudent(code, s ? s.student : code);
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

    card.name.textContent = session.student;
    card.meta.textContent = `Class: ${session.cls} | Code: ${session.code}`;
    card.status.textContent = statusText(session);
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
    card.forceSubmitButton.hidden = session.status !== 'started';
  }

  function onExaminerSession(session, code) {
    if (!session) {
      if (code) {
        examiner.sessions.delete(code);
        removeCard(code);
      }
      refreshStudentRows();
      renderSendButton();
      el.monitorEmpty.hidden = examiner.cards.size > 0;
      return;
    }
    examiner.sessions.set(session.code, session);
    if (session.prof === EXAMINER_NAME && session.status !== 'waiting') {
      renderCard(session);
    } else {
      removeCard(session.code);
    }
    refreshStudentRows();
    renderSendButton();
    el.monitorEmpty.hidden = examiner.cards.size > 0;
  }

  function onExaminerSnapshot(sessions) {
    const hadCards = examiner.cards.size > 0;
    const seen = new Set();
    examiner.sessions.clear();
    for (const session of sessions) {
      examiner.sessions.set(session.code, session);
      if (session.prof === EXAMINER_NAME && session.status !== 'waiting') {
        seen.add(session.code);
        renderCard(session);
      }
    }
    for (const existingCode of [...examiner.cards.keys()]) {
      if (!seen.has(existingCode)) removeCard(existingCode);
    }
    refreshStudentRows();
    renderSendButton();
    el.monitorEmpty.hidden = examiner.cards.size > 0;
    if (hadCards && examiner.cards.size === 0) {
      showMessage('Server session state was reset. Students must reload to obtain new pairing codes.', true);
    }
  }

  async function startMonitorSubscription() {
    await store.loginExaminer(EXAMINER_NAME);
    if (examiner.unwatch) examiner.unwatch();
    examiner.unwatch = store.watch(null, onExaminerSession, { onSnapshot: onExaminerSnapshot });
  }

  async function signIn() {
    examiner.sessions.clear();
    examiner.cards.clear();
    el.cards.replaceChildren();
    el.profName.textContent = EXAMINER_NAME;
    el.monitorEmpty.textContent = 'No students are paired yet. Use Pair students to link a device.';
    renderClasses();
    try {
      await startMonitorSubscription();
      examiner.signedIn = true;
      showPanel('examiner');
      showExaminerSection('classes');
    } catch (err) {
      showPanel('login');
      showMessage(`Could not sign in: ${err.message}`, true);
    }
  }

  async function signOut() {
    examiner.signedIn = false;
    if (examiner.unwatch) examiner.unwatch();
    examiner.unwatch = null;
    examiner.cls = null;
    examiner.student = null;
    await store.logoutExaminer();
    showPanel('student');
    el.examinerButton.focus();
  }

  function bindEvents() {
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
    el.navToggle.addEventListener('click', () => setNavCollapsed(!el.examinerApp.classList.contains('nav-collapsed')));
    el.chooseUpload.addEventListener('click', () => el.examFile.click());
    el.chooseEditor.addEventListener('click', () => showExamStep('edit'));
    el.sideToggle.addEventListener('click', () => setSideCollapsed(!el.editorShell.classList.contains('side-collapsed')));
    el.editorSplitter.addEventListener('pointerdown', startPanelResize);
    el.backToChoose.addEventListener('click', () => showExamStep('choose'));
    el.toSend.addEventListener('click', goToSend);
    el.backToEdit.addEventListener('click', () => showExamStep('edit'));
    el.navMonitor.addEventListener('click', () => showExaminerSection('monitor'));
    el.canvasAll.addEventListener('click', () => {
      showMessage('Canvas is not connected in this demo. No student answers were uploaded.', true);
    });
    el.btnBackClasses.addEventListener('click', () => showExaminerSection('classes'));
    el.btnBackStudents.addEventListener('click', () => showExaminerSection('students'));
    el.pairForm.addEventListener('submit', linkDevice);
    el.pairInputs.forEach((input, index) => {
      input.addEventListener('focus', () => input.select());
      input.addEventListener('click', () => input.select());
      input.addEventListener('input', () => {
        hidePairError();
        if (input.value && index < el.pairInputs.length - 1) el.pairInputs[index + 1].focus();
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Backspace' && !input.value && index > 0) {
          event.preventDefault();
          el.pairInputs[index - 1].value = '';
          el.pairInputs[index - 1].focus();
        } else if (event.key === 'ArrowLeft' && index > 0) {
          event.preventDefault();
          el.pairInputs[index - 1].focus();
        } else if (event.key === 'ArrowRight' && index < el.pairInputs.length - 1) {
          event.preventDefault();
          el.pairInputs[index + 1].focus();
        }
      });
      input.addEventListener('paste', (event) => {
        if (!event.clipboardData) return;
        event.preventDefault();
        const pasted = event.clipboardData.getData('text').replace(/\s+/g, '');
        const start = pasted.length === el.pairInputs.length ? 0 : index;
        if (!pasted || pasted.length > el.pairInputs.length - start) {
          showPairError('Paste up to 6 characters of the pairing code.');
          return;
        }
        hidePairError();
        [...pasted].forEach((character, offset) => { el.pairInputs[start + offset].value = character; });
        el.pairInputs[Math.min(start + pasted.length, el.pairInputs.length - 1)].focus();
      });
    });
    el.examInput.addEventListener('input', renderPreview);
    el.examInput.addEventListener('input', renderLineNumbers);
    el.examInput.addEventListener('scroll', () => { el.examGutter.scrollTop = el.examInput.scrollTop; });
    el.examFile.addEventListener('change', loadExamFile);
    el.sample.addEventListener('click', () => {
      el.examInput.value = SAMPLE_EXAM;
      renderLineNumbers();
      renderPreview();
    });
    el.send.addEventListener('click', sendExam);
  }

  return {
    init() {
      bindEvents();
      renderLineNumbers();
      renderPreview();
    },
    async onReconnect() {
      if (examiner.signedIn) {
        try {
          await startMonitorSubscription();
        } catch (_) {
          /* reconnect cycle will retry on next socket open */
        }
      }
    }
  };
}
