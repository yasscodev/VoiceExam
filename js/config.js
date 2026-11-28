export const PROMPT_LANG = 'en-US';
export const MAX_LOG_ENTRIES = 40;
export const MAX_CODE_ATTEMPTS = 20;
export const EXAMINER_NAME = 'Prof. Driss Bennani';
export const SESSION_STORAGE_KEY = 'voiceexam.student.session';

// 32 symbols with no I, O, 0 or 1. Each byte is masked with & 31 for uniform selection.
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

export const ROSTER = [
  { name: 'Computer Science 101', students: ['Amina Haddad', 'Youssef Benali', 'Lina Mansouri', 'Omar Tazi'] },
  { name: 'Biology 200', students: ['Sara El Idrissi', 'Karim Lahlou', 'Nour Berrada'] }
];

export const SAMPLE_EXAM = `1. What is the capital of Morocco?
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

export const RECOGNITION_ERRORS = {
  'not-allowed': 'Microphone access is blocked. Allow the microphone for this site in Chrome, then press Retry.',
  'service-not-allowed': 'Microphone access is blocked. Allow the microphone for this site in Chrome, then press Retry.',
  'audio-capture': 'No microphone was found. Connect a microphone, then press Retry.',
  'network': 'Speech recognition could not reach its online service. Check your internet connection, then press Retry.'
};

export const LANG_PACKS = {
  'en-US': {
    questionHeader: (idx, total) => `Question ${idx} of ${total}.`,
    optionLabel: (label) => `Option ${label}.`,
    pendingPrompt: (text) => `Your answer is ${text}. Say confirm to keep it, or change to answer again.`,
    confirmedPrompt: (text) => `Your confirmed answer is ${text}. Say a new answer to replace it, or say after to move on.`,
    emptyPrompt: 'Say your answer.',
    audioAdvice: 'You can speak while I am reading. Please use headphones so I do not hear my own voice.',
    commandHelp: [
      'These are the keywords you can say.',
      'Repeat, to hear the question again.',
      'Before, to go to the previous question.',
      'After, to go to the next question.',
      'Summary, to review your progress.',
      'Submit, to review and submit your exam.',
      'Confirm, to keep your answer.',
      'Change, to answer again.',
      'To give a keyword as your answer, say answer, followed by your answer.'
    ],
    confirmReminder: 'Please say confirm to keep your answer, or change to answer again.',
    savedReadback: (text) => `You answered: ${text}. Say confirm to keep this answer, or change to answer again.`,
    confirmedPrefix: 'Answer confirmed.',
    confirmedLast: 'Answer confirmed. This is the last question. Say submit to review and finish, or before to go back.',
    noAnswerToConfirm: 'There is no answer to confirm yet. Please say your answer.',
    changePrompt: 'Okay. Please say your new answer.',
    firstQuestionNotice: 'You are already on the first question. Say after to go to the next question.',
    didNotCatch: 'Sorry, I did not catch that. Please try again.'
  },
  'fr-FR': {
    questionHeader: (idx, total) => `Question ${idx} sur ${total}.`,
    optionLabel: (label) => `Option ${label}.`,
    pendingPrompt: (text) => `Votre réponse est ${text}. Dites confirmer pour la garder, ou changer pour répondre à nouveau.`,
    confirmedPrompt: (text) => `Votre réponse confirmée est ${text}. Dites une nouvelle réponse pour la remplacer, ou suivant pour continuer.`,
    emptyPrompt: 'Dites votre réponse.',
    audioAdvice: 'Vous pouvez parler pendant la lecture. Utilisez un casque pour éviter que je reconnaisse ma propre voix.',
    commandHelp: [
      'Voici les mots-clés que vous pouvez dire.',
      'Répéter, pour réécouter la question.',
      'Précédent, pour revenir à la question précédente.',
      'Suivant, pour passer à la question suivante.',
      'Résumé, pour vérifier votre progression.',
      'Soumettre, pour vérifier et terminer votre examen.',
      'Confirmer, pour garder votre réponse.',
      'Changer, pour répondre à nouveau.',
      'Pour donner un mot-clé comme réponse, dites réponse, suivi de votre réponse.'
    ],
    confirmReminder: 'Dites confirmer pour garder votre réponse, ou changer pour répondre à nouveau.',
    savedReadback: (text) => `Vous avez répondu : ${text}. Dites confirmer pour garder cette réponse, ou changer pour modifier.`,
    confirmedPrefix: 'Réponse confirmée.',
    confirmedLast: 'Réponse confirmée. C’est la dernière question. Dites soumettre pour vérifier et terminer, ou précédent pour revenir.',
    noAnswerToConfirm: 'Il n’y a pas encore de réponse à confirmer. Veuillez dire votre réponse.',
    changePrompt: 'D’accord. Veuillez dire votre nouvelle réponse.',
    firstQuestionNotice: 'Vous êtes déjà à la première question. Dites suivant pour passer à la question suivante.',
    didNotCatch: 'Désolé, je n’ai pas compris. Veuillez réessayer.'
  },
  'ar-SA': {
    questionHeader: (idx, total) => `السؤال ${idx} من ${total}.`,
    optionLabel: (label) => `الخيار ${label}.`,
    pendingPrompt: (text) => `إجابتك هي ${text}. قل تأكيد لحفظها أو تغيير للإجابة مرة أخرى.`,
    confirmedPrompt: (text) => `إجابتك المؤكدة هي ${text}. قل إجابة جديدة لاستبدالها أو قل التالي للمتابعة.`,
    emptyPrompt: 'قل إجابتك.',
    audioAdvice: 'يمكنك التحدث أثناء القراءة. استخدم سماعات الرأس حتى لا أسمع صوتي.',
    commandHelp: [
      'هذه هي الكلمات التي يمكنك قولها.',
      'أعد، لسماع السؤال مرة أخرى.',
      'السابق، للعودة إلى السؤال السابق.',
      'التالي، للانتقال إلى السؤال التالي.',
      'ملخص، لمراجعة تقدمك.',
      'إرسال، لمراجعة الامتحان وإرساله.',
      'تأكيد، لحفظ إجابتك.',
      'تغيير، للإجابة مرة أخرى.',
      'لاستخدام كلمة من الأوامر كإجابة، قل جواب ثم إجابتك.'
    ],
    confirmReminder: 'يرجى قول تأكيد لحفظ إجابتك أو تغيير للإجابة مرة أخرى.',
    savedReadback: (text) => `أجبت: ${text}. قل تأكيد لحفظ الإجابة أو تغيير لتعديلها.`,
    confirmedPrefix: 'تم تأكيد الإجابة.',
    confirmedLast: 'تم تأكيد الإجابة. هذا هو السؤال الأخير. قل إرسال للمراجعة والإنهاء، أو السابق للرجوع.',
    noAnswerToConfirm: 'لا توجد إجابة لتأكيدها بعد. يرجى قول إجابتك.',
    changePrompt: 'حسناً. يرجى قول إجابتك الجديدة.',
    firstQuestionNotice: 'أنت بالفعل في السؤال الأول. قل التالي للانتقال إلى السؤال التالي.',
    didNotCatch: 'عذراً، لم أفهم ذلك. يرجى المحاولة مرة أخرى.'
  }
};

export function getLangPack(lang) {
  return LANG_PACKS[lang] || LANG_PACKS['en-US'];
}
