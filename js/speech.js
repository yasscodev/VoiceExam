import { PROMPT_LANG, RECOGNITION_ERRORS } from './config.js';

const MAX_CHUNK_CHARS = 180;
const STALL_TIMEOUT_MS = 15_000;
const PART_PAUSE_MS = 300;

export const SpeechRecognitionCtor = typeof window !== 'undefined'
  ? (window.SpeechRecognition || window.webkitSpeechRecognition)
  : null;
export const ttsSupported = typeof window !== 'undefined'
  && 'speechSynthesis' in window
  && 'SpeechSynthesisUtterance' in window;

/**
 * Splits long text into shorter phrases so Chrome's speech synthesis does not stall
 * on long utterances (~15s cutoff bug).
 */
export function splitSpeechChunks(text, maxLen = MAX_CHUNK_CHARS) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  const sentences = clean.split(/(?<=[.!?،؛])\s+/);
  for (const sentence of sentences) {
    if (sentence.length <= maxLen) {
      chunks.push(sentence);
      continue;
    }
    const words = sentence.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (current && current.length + 1 + word.length > maxLen) {
        chunks.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current) chunks.push(current);
  }
  return chunks;
}

function expandSpeechParts(parts, defaultLang) {
  const expanded = [];
  for (const part of parts) {
    if (!part || !part.text) continue;
    const lang = part.lang || defaultLang;
    for (const chunk of splitSpeechChunks(part.text)) {
      expanded.push({ text: chunk, lang });
    }
  }
  return expanded;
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

export function createSpeechController({ interimEl, onInput, onError, onLog, onStatusChange }) {
  let recognition = null;
  let listeningEnabled = false;
  let wantListening = false;
  let speaking = false;
  let speechToken = 0;
  let partTimer = null;
  let watchdogTimer = null;
  let runningCheck = () => false;

  function updateStatus() {
    onStatusChange({ speaking, wantListening, listeningEnabled });
  }

  function pauseListening() {
    wantListening = false;
    if (recognition) {
      try {
        recognition.abort();
      } catch (_) {
        /* recognition was not running */
      }
    }
    updateStatus();
  }

  function stopListening() {
    listeningEnabled = false;
    pauseListening();
  }

  function startListening() {
    if (!listeningEnabled || !recognition || !runningCheck() || speaking) return;
    wantListening = true;
    try {
      recognition.start();
    } catch (err) {
      if (err.name !== 'InvalidStateError') {
        wantListening = false;
        listeningEnabled = false;
        onError(`Speech recognition could not start: ${err.message}. Press Retry.`, null, { recognitionError: true });
      }
    }
    updateStatus();
  }

  function enableListening({ interrupt = true } = {}) {
    if (!recognition || !runningCheck()) return false;
    listeningEnabled = true;
    if (interrupt && speaking) cancelSpeech();
    startListening();
    return true;
  }

  function setupRecognition(lang = PROMPT_LANG) {
    if (!SpeechRecognitionCtor) return;
    if (!recognition) {
      recognition = new SpeechRecognitionCtor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        if (!listeningEnabled || !wantListening || speaking || !runningCheck()) return;
        let finalText = '';
        let interimText = '';
        let sawFinal = false;
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result.isFinal) {
            sawFinal = true;
            finalText += result[0].transcript;
          } else {
            interimText += result[0].transcript;
          }
        }
        interimEl.textContent = interimText ? `Hearing: ${interimText}` : '';
        if (!sawFinal) return;
        wantListening = false;
        onInput(finalText, 'Heard');
      };
      recognition.onerror = (event) => {
        if (event.error === 'no-speech' || event.error === 'aborted') return;
        if (!listeningEnabled || !wantListening) return;
        wantListening = false;
        listeningEnabled = false;
        onError(
          RECOGNITION_ERRORS[event.error] || `Speech recognition stopped with the error ${event.error}. Press Retry.`,
          null,
          { recognitionError: true }
        );
        updateStatus();
      };
      recognition.onend = () => {
        interimEl.textContent = '';
        if (wantListening) {
          setTimeout(() => {
            if (wantListening && runningCheck()) startListening();
          }, 300);
        }
        updateStatus();
      };
    }
    recognition.lang = lang;
  }

  function unlock() {
    if (ttsSupported) speechSynthesis.speak(new SpeechSynthesisUtterance(' '));
  }

  function cancelSpeech() {
    speechToken += 1;
    clearTimeout(partTimer);
    clearTimeout(watchdogTimer);
    partTimer = null;
    watchdogTimer = null;
    speaking = false;
    if (ttsSupported) speechSynthesis.cancel();
    updateStatus();
  }

  function say(message, { resume = true, lang = PROMPT_LANG } = {}) {
    const rawParts = Array.isArray(message) ? message : [{ text: message, lang }];
    const parts = expandSpeechParts(rawParts, lang);
    const spoken = parts.map((p) => p.text).join(' ');
    const token = ++speechToken;

    clearTimeout(partTimer);
    clearTimeout(watchdogTimer);
    partTimer = null;
    watchdogTimer = null;
    if (!resume || !runningCheck()) stopListening();
    else pauseListening();
    if (spoken) onLog('App', spoken);
    speaking = true;
    updateStatus();

    let finished = false;
    let lastProgressAt = Date.now();

    const done = (stopAudio = false) => {
      if (finished || token !== speechToken) return;
      finished = true;
      clearTimeout(partTimer);
      clearTimeout(watchdogTimer);
      partTimer = null;
      watchdogTimer = null;
      if (stopAudio) speechSynthesis.cancel();
      speaking = false;
      if (resume && runningCheck()) startListening();
      updateStatus();
    };

    if (!ttsSupported || !parts.length) {
      done();
      return;
    }

    // Adaptive watchdog: waits while Chrome is actively speaking, only unblocking if silent/stalled.
    const scheduleWatchdog = () => {
      clearTimeout(watchdogTimer);
      watchdogTimer = setTimeout(() => {
        if (finished || token !== speechToken) return;
        if (partTimer !== null || speechSynthesis.speaking || speechSynthesis.pending) {
          if (Date.now() - lastProgressAt < STALL_TIMEOUT_MS) {
            scheduleWatchdog();
            return;
          }
        }
        done(true);
      }, 1500);
    };

    speechSynthesis.cancel();
    const speakPart = (index) => {
      if (finished || token !== speechToken) return;
      const part = parts[index];
      const utterance = new SpeechSynthesisUtterance(part.text);
      utterance.lang = part.lang;
      utterance.rate = 0.85;
      utterance.onstart = () => { lastProgressAt = Date.now(); };
      const next = () => {
        if (finished || token !== speechToken) return;
        lastProgressAt = Date.now();
        if (index === parts.length - 1) done();
        else partTimer = setTimeout(() => {
          partTimer = null;
          speakPart(index + 1);
        }, PART_PAUSE_MS);
      };
      utterance.onend = next;
      utterance.onerror = next;
      speechSynthesis.speak(utterance);
    };
    speakPart(0);
    scheduleWatchdog();
  }

  async function checkMicrophone(onRetry, { speak = true, isCurrent = () => true } = {}) {
    if (!window.isSecureContext) {
      onError(
        'Voice input needs a secure address. Open this app at http://localhost:3000 on the laptop, or serve it over https. The buttons and text box still work.',
        null,
        { speak }
      );
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError('This browser cannot use the microphone. Use Google Chrome on a laptop.', onRetry, { speak });
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      return true;
    } catch (err) {
      if (isCurrent()) onError(microphoneErrorMessage(err), onRetry, { speak });
      return false;
    }
  }

  return {
    setRunningCheck(fn) { runningCheck = fn; },
    unlock,
    say,
    cancelSpeech,
    setupRecognition,
    enableListening,
    startListening,
    stopListening,
    checkMicrophone,
    isSpeaking: () => speaking,
    isListening: () => wantListening,
    isListeningEnabled: () => listeningEnabled
  };
}
