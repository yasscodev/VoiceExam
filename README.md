# VoiceExam

A voice-driven exam app for blind and visually impaired students, with examiner pairing and live monitoring.

## Start and test

Requires Node.js 18 or newer and Google Chrome.

```sh
npm install
npm test
npm start
```

The server prints:
- `http://localhost:3000` on the server machine
- `http://<your-LAN-IP>:3000` for other devices on the same network

Set `PORT` to use another port, for example `PORT=3123 npm start`.

The examiner can type or paste a pairing code into the six boxes. Use the arrow keys to move between boxes.

Once the welcome guide ends (or right away if the microphone is already allowed), the app reads each question and then waits for the student's answer or command. The microphone is off while the app reads so the app does not hear itself. Space (outside text fields) only stops the reading: while the app is reading, Space stops it and lets the student answer right away, with no sound or spoken cue. When the app is silent, Space does nothing. When an answer is captured, the app reads it back and then waits again. The status line shows the current state, and shows "Microphone is off. Press Retry." when the microphone is not open. Escape while the app is speaking does the same as Space. Saying "keywords", or pressing the Keywords button, reads the full list of spoken commands. When an answer is waiting for confirmation, the app first reads the saved answer, then asks the student to say confirm or change.

## Modular architecture

### Server (CommonJS)
- `server.js` — Top-down HTTP static whitelist server, WebSocket server, heartbeat, and TTL pruning loop.
- `lib/session-store.js` — In-memory session store, compare-and-set (`expect`) checks, role/state-machine transitions, per-session student tokens, and TTL pruning.
- `lib/protocol.js` — WebSocket message router, examiner session auth registry, and per-socket rate limiter.

### Client (ES modules + swappable `store.js`)
- `store.js` — Transport module exposing `window.VoiceExamStore` with reconnect, token forwarding, and server snapshot reconciliation.
- `app.js` — Top-down bootstrapper wiring student, examiner, compatibility banners, and connection status.
- `js/config.js` — Constants, roster, sample exam, and localized prompt packs (`en-US`, `fr-FR`, `ar-SA`).
- `js/dom.js` — Safe DOM element lookup and `textContent`-only log helpers.
- `js/exam-parser.js` — Plain-text exam parser supporting blank lines, numbered questions, multi-line text, and `A-H` options (`A)`, `A.`, `A:`).
- `js/voice-commands.js` — Command normalization, English/French/Arabic command aliases, synonyms (`next`, `previous`, `yes`, `summary`), `"answer ..."` escape prefix, and MCQ choice disambiguation.
- `js/speech.js` — Chunked `SpeechSynthesis` playback with active stall-checking watchdog and `SpeechRecognition` / microphone diagnostics.
- `js/student.js` — Student state machine: visual pairing code display, `sessionStorage` reload recovery, two-step submit on `submit`, `next` moves to the following question in order, and says you are already on the last question when there is none after it, and answer export.
- `js/examiner.js` — Examiner workflow: server-authenticated demo sign-in, student pairing and unpairing, force-submit, a three-step exam flow (choose upload or editor, check the text with a live preview and warnings, then send), a collapsible side menu that collapses on entering the editor, a collapsible right preview panel in the editor that opens each time the editor is entered and can be resized by dragging its divider, live monitor with server-reset detection, and a single illustrative **Upload all students to Canvas** button. `js/exam-parser.js` also reads roman-numeral questions (`i.`, `ii.`) and warns about out-of-order numbers or merged questions.

## Security & known limits

- Demo login (`Prof. Driss Bennani`) is simulated via `loginExaminer` in `lib/protocol.js`; replace `verifyExaminerLogin()` with Microsoft Entra ID / OIDC JWT verification before production deployment.
- WebSocket mutations and `watch(null)` require valid examiner or per-session student capability tokens, and `get`/`patch` calls are rate-limited per socket.
- Sessions live in memory and are lost on server restart (`waiting` sessions expire after 30 minutes; active/graded sessions after 12 hours).
- Chrome `SpeechRecognition` requires `localhost` or HTTPS and an internet connection; real human microphone speech and installed OS voices must be checked in Chrome on the target device.
