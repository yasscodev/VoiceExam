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
    pendingPrompt: (text) => `Your answer is ${text}. Say the word confirm to keep it, or the word change to answer again.`,
    confirmedPrompt: (text) => `Your confirmed answer is ${text}. Say a new answer to replace it, or say next to move on.`,
    emptyPrompt: 'Say your answer.',
    audioAdvice: 'How to use this app. I will wait for your answer when I finish reading. While I am reading, press the space bar to stop me and answer right away.',
    commandHelp: [
      'These are the keywords you can say.',
      'Repeat, to hear the question again.',
      'Before, to go to the previous question.',
      'Next, to go to the next question.',
      'Summary, to review your progress.',
      'Submit, to review and submit your exam.',
      'Confirm, to keep your answer.',
      'Change, to answer again.',
      'Keywords, to hear this list again.',
      'To give a keyword as your answer, say answer, followed by your answer.'
    ],
    confirmReminder: (text) => `Your answer is ${text}. Please say confirm to keep it, or change to answer again.`,
    savedReadback: (text) => `You answered: ${text}. Say the word confirm to keep this answer, or the word change to answer again.`,
    confirmedPrefix: 'Answer confirmed.',
    confirmedLast: 'Answer confirmed. This is the last question. Say submit to review and finish, or before to go back.',
    noAnswerToConfirm: 'There is no answer to confirm yet. Please say your answer.',
    changePrompt: 'Okay. Please say your new answer.',
    firstQuestionNotice: 'You are already on the first question. Say next to go to the next question.',
    lastQuestionNotice: 'You are already on the last question. Say submit to review and finish.',
    submitBlockedUnconfirmed: 'Your exam is not submitted yet. Please say confirm to keep this answer, or say change to leave this question empty.',
    didNotCatch: 'Sorry, I did not catch that. Please try again.'
  },
  'fr-FR': {
    questionHeader: (idx, total) => `Question ${idx} sur ${total}.`,
    optionLabel: (label) => `Option ${label}.`,
    pendingPrompt: (text) => `Votre réponse est ${text}. Dites le mot confirmer pour la garder, ou le mot changer pour répondre à nouveau.`,
    confirmedPrompt: (text) => `Votre réponse confirmée est ${text}. Dites une nouvelle réponse pour la remplacer, ou suivant pour continuer.`,
    emptyPrompt: 'Dites votre réponse.',
    audioAdvice: 'Comment utiliser cette application. J’écouterai votre réponse dès que j’aurai fini de parler. Pendant que je parle, appuyez sur la barre d’espace pour m’arrêter et commencer à écouter tout de suite.',
    commandHelp: [
      'Voici les mots-clés que vous pouvez dire.',
      'Répéter, pour réécouter la question.',
      'Précédent, pour revenir à la question précédente.',
      'Suivant, pour passer à la question suivante.',
      'Résumé, pour vérifier votre progression.',
      'Soumettre, pour vérifier et terminer votre examen.',
      'Confirmer, pour garder votre réponse.',
      'Changer, pour répondre à nouveau.',
      'Mots-clés, pour réentendre cette liste.',
      'Pour donner un mot-clé comme réponse, dites réponse, suivi de votre réponse.'
    ],
    confirmReminder: (text) => `Votre réponse est ${text}. Veuillez dire confirmer pour la garder, ou changer pour répondre à nouveau.`,
    savedReadback: (text) => `Vous avez répondu : ${text}. Dites le mot confirmer pour garder cette réponse, ou le mot changer pour modifier.`,
    confirmedPrefix: 'Réponse confirmée.',
    confirmedLast: 'Réponse confirmée. C’est la dernière question. Dites soumettre pour vérifier et terminer, ou précédent pour revenir.',
    noAnswerToConfirm: 'Il n’y a pas encore de réponse à confirmer. Veuillez dire votre réponse.',
    changePrompt: 'D’accord. Veuillez dire votre nouvelle réponse.',
    firstQuestionNotice: 'Vous êtes déjà à la première question. Dites suivant pour passer à la question suivante.',
    lastQuestionNotice: 'Vous êtes déjà à la dernière question. Dites soumettre pour terminer.',
    submitBlockedUnconfirmed: 'Votre examen n\'est pas encore envoyé. Dites confirmer pour garder cette réponse, ou dites changer pour laisser cette question vide.',
    didNotCatch: 'Désolé, je n’ai pas compris. Veuillez réessayer.'
  },
  'ar-SA': {
    questionHeader: (idx, total) => `السؤال ${idx} من ${total}.`,
    optionLabel: (label) => `الخيار ${label}.`,
    pendingPrompt: (text) => `إجابتك هي ${text}. قل كلمة تأكيد لحفظها، أو كلمة تغيير للإجابة مرة أخرى.`,
    confirmedPrompt: (text) => `إجابتك المؤكدة هي ${text}. قل إجابة جديدة لاستبدالها أو قل التالي للمتابعة.`,
    emptyPrompt: 'قل إجابتك.',
    audioAdvice: 'طريقة استخدام التطبيق. سأستمع إلى إجابتك بعد أن أنتهي من الكلام. أثناء قراءتي، اضغط على مفتاح المسافة لإيقافي والبدء في الاستماع فوراً.',
    commandHelp: [
      'هذه هي الكلمات التي يمكنك قولها.',
      'أعد، لسماع السؤال مرة أخرى.',
      'السابق، للعودة إلى السؤال السابق.',
      'التالي، للانتقال إلى السؤال التالي.',
      'ملخص، لمراجعة تقدمك.',
      'إرسال، لمراجعة الامتحان وإرساله.',
      'تأكيد، لحفظ إجابتك.',
      'تغيير، للإجابة مرة أخرى.',
      'الكلمات، لسماع هذه القائمة مرة أخرى.',
      'لاستخدام كلمة من الأوامر كإجابة، قل جواب ثم إجابتك.'
    ],
    confirmReminder: (text) => `إجابتك هي ${text}. يرجى قول تأكيد لحفظها، أو تغيير للإجابة مرة أخرى.`,
    savedReadback: (text) => `أجبت: ${text}. قل كلمة تأكيد لحفظ الإجابة، أو كلمة تغيير لتعديلها.`,
    confirmedPrefix: 'تم تأكيد الإجابة.',
    confirmedLast: 'تم تأكيد الإجابة. هذا هو السؤال الأخير. قل إرسال للمراجعة والإنهاء، أو السابق للرجوع.',
    noAnswerToConfirm: 'لا توجد إجابة لتأكيدها بعد. يرجى قول إجابتك.',
    changePrompt: 'حسناً. يرجى قول إجابتك الجديدة.',
    firstQuestionNotice: 'أنت بالفعل في السؤال الأول. قل التالي للانتقال إلى السؤال التالي.',
    lastQuestionNotice: 'أنت بالفعل في السؤال الأخير. قل إرسال للمراجعة والإنهاء.',
    submitBlockedUnconfirmed: 'لم يتم إرسال الامتحان بعد. قل تأكيد للاحتفاظ بهذه الإجابة، أو قل تغيير لترك هذا السؤال فارغاً.',
    didNotCatch: 'عذراً، لم أفهم ذلك. يرجى المحاولة مرة أخرى.'
  }
};

export function getLangPack(lang) {
  return LANG_PACKS[lang] || LANG_PACKS['en-US'];
}
