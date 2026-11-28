const QUESTION_RE = /^(?:question\s*)?(\d+)\s*[.):]\s*(.*)$/i;
const CHOICE_RE = /^\(?([A-Ha-h])(?:\)\s*|\.\s+|:\s+)(.+)$/;

function appendLine(target, field, line) {
  target[field] = target[field] ? `${target[field]} ${line}` : line;
}

/**
 * Parses plain-text exam content into numbered questions with optional choices.
 * Supports blank-line separation, numbered questions (including text on the next line),
 * and A-H multiple-choice lines using `A)`, `A.`, or `A:`.
 */
export function parseExam(source) {
  if (typeof source !== 'string' || !source.trim()) return [];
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
      const lastChoice = current.choices[current.choices.length - 1];
      appendLine(lastChoice, 'text', line);
    } else {
      appendLine(current, 'text', line);
    }
  }

  return questions
    .map((q) => ({
      text: q.text.trim() || (q.choices.length ? 'Choose the correct option.' : ''),
      choices: q.choices
    }))
    .filter((q) => q.text)
    .map((q, index) => ({ number: index + 1, ...q }));
}
