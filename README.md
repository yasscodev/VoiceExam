# VoiceExam

A voice-driven exam app for blind students, with examiner mode and device pairing.

- **Student mode** (the default page): the page shows a 6-character pairing code, reads it aloud, and waits for an examiner. When the exam arrives, it reads each question and takes voice commands (`repeat`, `before`, `after`, `submit`, `confirm`, `change`). Answers are saved to the server as soon as they are confirmed. A grade is read aloud when it arrives.
- **Examiner mode** (click **Examiner login**): a demo sign-in, the class and student lists, device pairing by code, exam upload, and a live monitor with answers, a grade field, and a comment field.

## Start the app

Requires Node.js 18 or newer and Google Chrome.

```sh
npm install
npm start
```

The server prints two addresses:

- `http://localhost:3000` on the server machine
- `http://<your-LAN-IP>:3000` for other devices on the same network

Set `PORT` to use another port, for example `PORT=3123 npm start`.

## Test with two devices

1. **Student (laptop, Chrome).** Open `http://localhost:3000` and tap "Tap or press any key to start". A code appears on screen and is read aloud.
2. **Professor (any second device).** Open the LAN address, for example `http://10.0.0.5:3000`. Click **Examiner login**, then **Sign in with Microsoft**. Sign-in is a demo only and logs in as Prof. Samira Alaoui.
3. Choose a class, then a student, and enter the code from the student's screen. Click **Link device**. The student device says "Paired with ...".
4. Pair a second student the same way if you want. Go to **Upload exam**, click **Load sample exam** (or paste or load a `.txt` file; separate questions with a blank line), and click **Send exam to N students**. The student device starts reading.
5. The student answers by voice and says **confirm**. The professor's card updates live with the progress and confirmed answers. Expand the card to see them.
6. The student says **submit** twice. The card shows **Submitted**. The professor enters a grade out of 20, adds a comment, and clicks **Save grade**. The student device reads the grade aloud.

**Use a laptop for the student.** Chrome allows microphone and speech recognition only on `localhost` or HTTPS. A phone that opens the LAN address has no microphone for voice input. The app still works there with the **Repeat**, **Before**, **After**, and typed-input controls.

## Backup controls

The student page always shows **Repeat question**, **Before**, **After**, **Confirm**, **Change**, **Submit exam**, and a text box. If the microphone is denied or fails, an error explains the fix and a **Retry** button appears. The exam still runs.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Markup and CSS for both modes. Loads `store.js` and `app.js`. |
| `app.js` | All student and examiner logic. Speech, commands, pairing, upload, monitor, and grading. |
| `store.js` | Storage module (`VoiceExamStore`) with `get`, `set`, `patch`, and `watch`, plus connection status and auto-reconnect. The browser only talks to the server through this module. |
| `server.js` | Static file server and WebSocket server (`/ws`). Holds sessions in memory. |
| `package.json` | `npm start` and the `ws` dependency. |

## Backend choice

The app uses **Option B**: a small Node.js server with WebSockets and in-memory storage, started with `npm start`. Firebase and Supabase need accounts and keys, which the team does not have yet. The BroadcastChannel and localStorage fallback is not implemented. The examiner and student must both reach the same server.

To switch backends, replace the internals of `store.js` and keep the same `get`, `set`, `patch`, and `watch` API. Nothing else needs to change.

Server data is lost when the server restarts. Pairing codes are not cleaned up, so each page load leaves a `waiting` session until the server restarts.

## Known limits

- The server has no authentication, and the demo sign-in is fake. Do not use it for real exams.
- The roster (two classes) is hardcoded in `app.js` (`ROSTER`).
- The reading language selector (English, French, Arabic) sets the voice for the exam questions. The app's own prompts and command words stay in English.
- Speech quality and recognition depend on the voices and the network installed in Chrome. Check them on the target laptop before an exam.

## Testing

The checklist above covers the manual two-device run. The automated check drives both sides with a mocked microphone and speech engine. It is not run in this repo, so the results do not prove real speech behavior.

## Next steps

- Use real Microsoft sign-in and a real database.
- Add a BroadcastChannel and localStorage fallback so two tabs can run the demo without a server.
- Prune stale `waiting` sessions, and retry failed progress saves on a timer instead of only on reconnect.
- Support Word and PDF upload, equations, and braille display output.
