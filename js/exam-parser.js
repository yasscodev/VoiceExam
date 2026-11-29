const DIGIT_MARKER_RE = /^(?:question\s*)?(\d+)\s*[.):]\s*(.*)$/i;
const ROMAN_MARKER_RE = /^(?:question\s*)?([ivxlcdm]+)\s*[.):]\s*(.*)$/i;
const ROMAN_TOKEN_RE = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
const ROMAN_VALUES = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
const CHOICE_RE = /^\(?([A-Ha-h])(?:\)\s*|\.\s+|:\s+)(.+)$/;

function appendLine(target, field, line) {
  target[field] = target[field] ? `${target[field]} ${line}` : line;
}

function romanToInt(token) {
  const upper = token.toUpperCase();
  if (!ROMAN_TOKEN_RE.test(upper) || !upper) return null;
  let total = 0;
  for (let i = 0; i < upper.length; i++) {
    const value = ROMAN_VALUES[upper[i]];
    const next = ROMAN_VALUES[upper[i + 1]] || 0;
    total += value < next ? -value : value;
  }
  return total;
}

// Returns the question marker on a line ("3.", "question 3:", "iii)"), or null.
function readMarker(line) {
  const digit = DIGIT_MARKER_RE.exec(line);
  if (digit) return { kind: 'digit', token: digit[1], value: Number(digit[1]), text: digit[2].trim() };
  const roman = ROMAN_MARKER_RE.exec(line);
  const value = roman ? romanToInt(roman[1]) : null;
  if (value) return { kind: 'roman', token: roman[1], value, text: roman[2].trim() };
  return null;
}

/**
 * Parses plain-text exam content into numbered questions with optional choices,
 * and reports problems the examiner should check before sending.
 * Supports blank-line separation, digit (1.) and roman (i.) question markers,
 * and A-H multiple-choice lines using `A)`, `A.`, or `A:`.
 * Roman markers start a question only when they are the next expected number,
 * so choices such as `C)` and `D)` are not mistaken for numerals.
 */
export function analyzeExam(source) {
  const warnings = [];
  if (typeof source !== 'string' || !source.trim()) return { questions: [], warnings };

  const records = [];
  let current = null;
  let expected = 1;

  const startRecord = (text, lineNo) => {
    current = { text, choices: [], line: lineNo };
    records.push(current);
  };

  source.split(/\r?\n/).map((line) => line.trim()).forEach((line, index) => {
    const lineNo = index + 1;
    if (!line) {
      current = null;
      return;
    }

    const marker = readMarker(line);
    const choice = CHOICE_RE.exec(line);

    if (marker && (marker.kind === 'digit' || marker.value === expected)) {
      if (marker.value !== expected) {
        warnings.push(`Line ${lineNo}: question ${marker.token} is out of order (expected ${expected}).`);
      }
      expected = marker.value + 1;
      startRecord(marker.text, lineNo);
      return;
    }

    if (choice && current) {
      current.choices.push({ label: choice[1].toUpperCase(), text: choice[2].trim(), line: lineNo });
      return;
    }

    if (marker && !choice) {
      warnings.push(`Line ${lineNo}: "${marker.token}." is out of order, so check the numbering.`);
    }

    if (!current) {
      startRecord(line, lineNo);
    } else {
      const target = current.choices.length ? current.choices[current.choices.length - 1] : current;
      appendLine(target, 'text', line);
    }
  });

  const questions = [];
  for (const record of records) {
    const text = record.text.trim() || (record.choices.length ? 'Choose the correct option.' : '');
    if (!text) {
      warnings.push(`Line ${record.line}: this question has no text, so it was skipped.`);
      continue;
    }
    questions.push({
      number: questions.length + 1,
      text,
      choices: record.choices.map(({ label, text: choiceText }) => ({ label, text: choiceText }))
    });
  }

  for (const question of questions) {
    const labels = question.choices.map((choice) => choice.label);
    if (new Set(labels).size !== labels.length) {
      warnings.push(`Question ${question.number} has a choice label twice. Two questions may have been merged; check the blank lines.`);
    }
    if (question.choices.length === 1) {
      warnings.push(`Question ${question.number} has only one answer choice.`);
    }
  }

  return { questions, warnings };
}

export function parseExam(source) {
  return analyzeExam(source).questions;
}
