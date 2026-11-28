import { MAX_LOG_ENTRIES } from './config.js';

export function $(id) {
  return document.getElementById(id);
}

export function getElements() {
  return {
    compat: $('compat'),
    connection: $('connection'),
    error: $('error'),
    errorText: $('error-text'),
    retry: $('btn-retry'),
    examinerButton: $('btn-examiner'),
    studentRoot: $('student-root'),
    pairView: $('pair-view'),
    pairTitle: $('pair-title'),
    pairCode: $('pair-code'),
    pairStatus: $('pair-status'),
    newCode: $('btn-new-code'),
    exam: $('exam-view'),
    progress: $('progress'),
    question: $('question'),
    choices: $('choices'),
    answer: $('answer'),
    status: $('status'),
    before: $('btn-before'),
    after: $('btn-after'),
    confirm: $('btn-confirm'),
    change: $('btn-change'),
    summaryBtn: $('btn-summary'),
    keywords: $('btn-keywords'),
    submit: $('btn-submit'),
    typedForm: $('typed-form'),
    typedInput: $('typed-input'),
    interim: $('interim'),
    log: $('log'),
    results: $('results-view'),
    resultsTitle: $('results-title'),
    summary: $('summary'),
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
    pairInputs: [...document.querySelectorAll('[data-pair-digit]')],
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
    canvasAll: $('btn-canvas-all'),
    monitorEmpty: $('monitor-empty'),
    cards: $('cards')
  };
}

export function createEl(tag, { className = '', text = '', attrs = {} } = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

export function logEntry(logEl, who, text) {
  const li = document.createElement('li');
  const label = document.createElement('strong');
  label.textContent = `${who}: `;
  li.append(label, document.createTextNode(text));
  logEl.prepend(li);
  while (logEl.children.length > MAX_LOG_ENTRIES) {
    logEl.lastElementChild.remove();
  }
}
