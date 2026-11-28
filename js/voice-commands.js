const COMMAND_ALIASES = {
  repeat: [
    'repeat', 'repeat question', 'repeat the question', 'again', 'say again', 'read again',
    'repeter', 'repeter la question', 'répéter', 'répéter la question', 'encore',
    'أعد', 'اعادة', 'إعادة', 'كرر', 'اعد السؤال'
  ],
  before: [
    'before', 'previous', 'previous question', 'back', 'go back',
    'precedent', 'précédent', 'question precedente', 'question précédente', 'avant', 'retour',
    'السابق', 'قبل', 'السؤال السابق', 'رجوع'
  ],
  after: [
    'after', 'next', 'next question', 'skip', 'forward', 'move on',
    'suivant', 'question suivante', 'apres', 'après', 'continuer',
    'التالي', 'بعد', 'السؤال التالي', 'تخطي'
  ],
  confirm: [
    'confirm', 'yes', 'keep', 'keep it', 'ok', 'okay', 'accept', 'save',
    'confirmer', 'oui', 'valider', 'garder', 'accepter',
    'تأكيد', 'تاكيد', 'نعم', 'موافق', 'حفظ'
  ],
  change: [
    'change', 'change answer', 'change my answer', 'no', 'redo', 'clear', 'edit', 'retry',
    'changer', 'modifier', 'non', 'recommencer', 'effacer',
    'تغيير', 'تعديل', 'لا', 'إعادة الإجابة'
  ],
  summary: [
    'summary', 'status', 'progress', 'review',
    'resume', 'résumé', 'statut', 'progres', 'progrès',
    'ملخص', 'الحالة', 'التقدم'
  ],
  submit: [
    'submit', 'submit exam', 'finish', 'finish exam', 'done',
    'soumettre', 'terminer', 'envoyer', 'finir',
    'إرسال', 'ارسال', 'تسليم', 'إنهاء', 'انهاء'
  ],
  keywords: [
    'keywords', 'keyword', 'list keywords', 'help', 'what can i say', 'commands',
    'mots clés', 'mots cles', 'aide', 'liste des mots',
    'الكلمات', 'الكلمات المفتاحية', 'مساعدة', 'الأوامر', 'الاوامر'
  ]
};

const COMMAND_LOOKUP = new Map();
for (const [canonical, phrases] of Object.entries(COMMAND_ALIASES)) {
  for (const phrase of phrases) {
    COMMAND_LOOKUP.set(phrase, canonical);
  }
}

const LETTER_HOMOPHONES = {
  a: 'A', ay: 'A', hey: 'A', eh: 'A',
  b: 'B', be: 'B', bee: 'B',
  c: 'C', see: 'C', sea: 'C',
  d: 'D', dee: 'D',
  e: 'E', ee: 'E',
  f: 'F', eff: 'F',
  g: 'G', gee: 'G',
  h: 'H', aitch: 'H'
};

const ANSWER_ESCAPE_RE = /^(?:my\s+answer\s+is|answer|ma\s+r[eé]ponse\s+est|r[eé]ponse|ال[إا]جابة|جواب)\s+(.+)$/i;

export function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:please|s il vous plait|svp|من فضلك)\s+/, '')
    .replace(/\s+(?:please|s il vous plait|svp|من فضلك)$/, '');
}

export function stripAnswerEscape(raw) {
  const trimmed = String(raw || '').trim();
  const match = ANSWER_ESCAPE_RE.exec(trimmed);
  if (!match) return { escaped: false, text: trimmed };
  return { escaped: true, text: match[1].trim() };
}

export function matchCommand(raw) {
  const normalized = normalizeText(raw);
  if (!normalized) return null;
  return COMMAND_LOOKUP.get(normalized) || null;
}

/**
 * Maps spoken single-letter or "option B" replies onto an MCQ choice when unambiguous.
 */
export function resolveChoiceAnswer(raw, choices = []) {
  const trimmed = String(raw || '').trim();
  if (!choices.length || !trimmed) return trimmed;

  const normalized = normalizeText(trimmed);
  const optionMatch = /^(?:option|choice|letter|choix|خيار)\s+([a-z]+)$/i.exec(normalized);
  const candidateToken = optionMatch ? optionMatch[1] : normalized;
  const letter = LETTER_HOMOPHONES[candidateToken];

  if (letter) {
    const matched = choices.find((c) => c.label.toUpperCase() === letter);
    if (matched) return `${matched.label}) ${matched.text}`;
  }

  const exactChoice = choices.find((c) => normalizeText(c.text) === normalized);
  if (exactChoice) return `${exactChoice.label}) ${exactChoice.text}`;

  return trimmed;
}
