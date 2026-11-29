---
marp: true
theme: default
paginate: true
size: 16:9
title: VoiceExam
style: |
  section {
    font-family: "Segoe UI", Arial, sans-serif;
    background: #f5f8fc;
    color: #0b1f3a;
    font-size: 26px;
    padding: 56px 72px;
  }
  section::after { color: #334e6f; font-size: 18px; }
  h1 { color: #082653; font-size: 58px; letter-spacing: -0.5px; }
  h2 { color: #082653; font-size: 42px; border-bottom: 4px solid #1f5fbf; padding-bottom: 10px; }
  h3 { color: #1f5fbf; font-size: 30px; }
  strong { color: #082653; }
  a { color: #1f5fbf; }
  code { background: #e6eef9; color: #082653; border-radius: 6px; padding: 2px 8px; }
  table { font-size: 24px; }
  th { background: #082653; color: #ffffff; }
  td, th { border: 1px solid #c9d6e8; padding: 8px 14px; }
  img { border-radius: 14px; border: 2px solid #c9d6e8; box-shadow: 0 6px 18px rgba(8, 38, 83, 0.15); }
  section.lead {
    background: linear-gradient(135deg, #082653 0%, #1f5fbf 100%);
    color: #ffffff;
    text-align: center;
  }
  section.lead h1 { color: #ffffff; font-size: 80px; }
  section.lead h2 { color: #d7e6ff; border: none; }
  section.lead strong { color: #ffffff; }
  section.divider {
    background: #082653;
    color: #ffffff;
    text-align: center;
  }
  section.divider h1 { color: #ffffff; }
  section.divider h2 { color: #d7e6ff; border: none; }
  .caption { font-size: 22px; color: #334e6f; margin-top: 8px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; align-items: start; }
---

<!-- _class: lead -->

# VoiceExam

## Voice-first exams for blind students

**Team:** Yassine Bouzid · Ayoub Eladlany · Kacem Lamhamdi

---

<!-- _class: divider -->

# Part 1: The goal

## What we solve, and why it matters

---

## The problem

- Blind students depend on **human readers** for exams.
- Readers are **inconsistent**, must be **booked in advance**, and may be **unavailable**.
- Students **can't review or navigate** the exam privately.

---

## Why it matters

- **Independence:** the student listens, moves, reviews, and submits without waiting for anyone.
- **Privacy:** no reader has to hear the questions or the student's answers.
- **Fairness:** every student hears the same question, read the same way, every time.
- **Availability:** no booking and no dependence on a reader's schedule.

---

## Our answer

VoiceExam lets a blind student take an exam **alone, by voice**.

- The app **reads each question aloud**, using the computer's built-in voice.
- The student **speaks** commands and answers.
- The app **reads the answer back** and asks to **confirm** or **change**.
- At the end, the student **downloads** the answers as a plain text file.

Runs in **Chrome** (Google's web browser) on a laptop. The professor's laptop runs the server; no reader to book.

---

<!-- _class: divider -->

# Part 2: How to use it

## Examiner side, then student side

---

## 1. Enter the student's code

<div class="cols">
<div>

![w:560](images/student-pairing.png)

<p class="caption">Student device: its six-character code.</p>

</div>
<div>

![w:560](images/student-paired.png)

<p class="caption">Linked: the student is waiting for the exam.</p>

</div>
</div>

---

## 2. Examiner signs in

![h:430](images/examiner-login.png)

<p class="caption">Demo sign-in, no password yet. The real version would use the school's Microsoft login.</p>

---

## 3. Choose a class and pair each student

<div class="cols">
<div>

![w:560](images/examiner-pair.png)

<p class="caption">Pick a class from the list.</p>

</div>
<div>

![w:560](images/examiner-students.png)

<p class="caption">Each student shows a six-character code on their device.</p>

</div>
</div>

---

## 4. Upload exam: step 1 of 3, choose

![h:430](images/upload-step1.png)

<p class="caption">Upload a plain text file (<code>.txt</code>), or type or paste the questions in the built-in editor.</p>

---

## 5. Upload exam: step 2 of 3, check the text

![h:460](images/upload-step2-check.png)

<p class="caption">Left: the exam text. Right: the preview of what the app understood, with the reading language.</p>

---

## 6. Upload exam: step 3 of 3, preview and send

![h:430](images/upload-step3-preview.png)

<p class="caption">Review the parsed questions, then send the exam to the paired students.</p>

---

## 7. Student answers by voice

![h:460](images/student-question.png)

<p class="caption">The app reads the question aloud. The screen shows what it heard.</p>

---

## 8. Examiner watches live

![h:430](images/examiner-live.png)

<p class="caption">Live monitor: each student's progress and answers, updated as they work.</p>

---

## Voice commands

| Say | What happens |
|---|---|
| **repeat** | Reads the same question again |
| **before** / **after** | Previous / next question. "Before" on the first question does nothing. "After" on the last question reminds the student to say submit. |
| **keywords** | Reads the list of commands |
| **summary** | Reads all answers so far |
| **confirm** / **change** | Keeps the answer, or records it again |
| **submit** (or **finish**, **done**) | Asks the student to confirm: the app reads the summary, then the student says submit again |
| **answer** *text* | Saves the text as the answer, even if it is a command word |
| *anything else* | Saved as the answer |

Unclear speech: the app asks the student to say it again.

---

## Space: skip the reading

<div class="cols">
<div>

- **No need to wait.** A blind student does not have to hear the whole question or the whole reading.
- **One key does it.** While the app is reading, pressing **Space** stops the speech and goes straight to answering. The microphone opens right away.
- **Easy to remember.** Space is a large, known key. The student does not need to remember a word to stop the reading.
- **Safe when silent.** When the app is not reading, Space does nothing.
- **Escape does the same** as Space.

</div>
<div>

![w:520](images/Faceless%20Silhouette%20Pointing%20at%20Laptop.png)

<p class="caption">The student's hand rests over the space bar, and a press stops the reading at once.</p>

</div>
</div>

---

## Built for accessibility

- **Fully voice-driven.** Every prompt is spoken.
- **Large buttons and high contrast** for low-vision users.
- **Shows what the app heard** on screen, for debugging and demos.
- **Clear errors** for microphone permission and speech recognition.
- **Stop reading** with Space or Escape.
- **Languages:** English, French, and Arabic.

---

<!-- _class: divider -->

# Part 3: Why it stands out

## Part 3 in short: how it works, and what happens when things go wrong

---

## The parts of the app

| Part | What it does |
|---|---|
| Student screen | Reads questions aloud, listens, and saves answers |
| Examiner screen | Uploads the exam, links students, and watches answers come in |
| Voice | Speaks the questions and listens for the student |
| Exam reader | Turns the text the examiner typed into questions |
| Connection | Keeps both screens in touch with the server |
| Server | Keeps each student's exam, checks every request, and sends updates |

---

## How speech works

**Speaking (text to speech)**

1. Long text is cut into pieces of about 180 characters, at sentence ends. Very long text can make the computer's voice freeze.
2. The pieces are read one after another, with a short 0.3-second pause and a slightly slower speed.
3. A checker runs every 1.5 seconds. If the voice has been silent for 15 seconds, it moves on, so the exam never gets stuck.

**Listening (speech recognition)**

4. The app listens for one phrase at a time, shows what it is hearing on screen, and uses the browser's best guess.
5. It pauses listening while it talks, so it does not hear its own voice.
6. The phrase is turned into lowercase and punctuation is removed. It is then checked against about 90 known phrases in English, French, and Arabic, such as "repeat" and "after".
7. Anything else is saved as the answer. On a multiple-choice question, "bee" or "option B" counts as **B**.

---

## How the devices connect and stay connected

```
Professor's laptop = server (runs now with `npm start`)
                                ▲
Student laptops (same classroom Wi-Fi) ─┘
```

1. **Built now:** the professor's laptop is the server. It keeps the exam in its memory. Students open its address on the classroom Wi-Fi, and this traffic needs no internet.
2. **Built now:** each student device gets a random six-character code and a **secret key** (a private pass only that device holds). The examiner links the code to a student.
3. **Built now:** each device keeps one live two-way link to the server. Saved answers appear on the examiner's screen at once.
4. **Built now:** if the link drops, the app reconnects and waits longer each try (0.5 s, 1 s, 2 s, up to 8 s). This is called **backoff**.
5. **Planned, not built yet:** the website download that installs VoiceExam on the professor's laptop, and a secure connection (HTTPS) so the microphone works.
---

## Internet: what it is and what it is not

- **Needs internet once (planned):** the professor downloads and installs VoiceExam from the website. Today the professor sets it up from the project folder, which needs internet to install Node.js and packages.
- **Needs no internet for the exam:** sign-in, the exam, linking students, saving answers, and live updates all run on the classroom Wi-Fi, between the students and the professor's laptop.
- **Students stay connected to the professor's local network.** **Using ETHERNET CABLES would be a major plus: it is very secure and blazingly fast.**

---

![h:480](images/server-per-professor.svg)

---

## Ready for the university: Canvas

<div class="cols">
<div>

![w:560](images/examiner-live.png)

<p class="caption">The "Upload all students to Canvas" button, next to each student's submitted exam.</p>

</div>
<div>

- **Submitted answers can go straight to Canvas.** One button sends every student's answers.
- **Connecting the professor's account** to the university makes it easier to plug into the university database.
- **Students never sign in.** They only enter a code, which is far more convenient for them.

</div>
</div>

---

## No artificial intelligence

- **Reading the exam:** simple rules. The program looks for patterns like "1." or "A)" and splits the text. It is like a very careful find-and-replace, not AI.
- **Commands:** a fixed list of about 90 phrases. Nothing is learned.
- **Answers:** saved as the student says them. No computer model decides what they mean.
- **Voice:** the browser handles the speech. In Chrome, the sound is sent to an online speech service that uses **AI** (software that learns patterns from large amounts of data). We did not build that AI, but voice input depends on it and on the internet.
- **Result:** nothing to download, train, or host. The app stays small and light.

---

## How the code is made, and why it is light

- **Pairing code:** made in the student's browser from 32 clear symbols (no I, O, 0, or 1): about **1.07 billion** possibilities. The server refuses codes already in use.
- **One pass over the lines:** only **0.46 ms** for 200 questions.
- **Resource use:** no AI model, no database, one add-on package, and no build step. A 200-question exam is about **79 kilobytes**.
- **Generousity:** up to 2,000 exam takers can be handled by one device.

<p class="caption">Measured on my laptop.</p>


---

## Next steps

1. **Package VoiceExam for the professor's laptop**, installable from the website, and **secure the classroom connection** so microphones work.
2. **Word and PDF upload** for exam files, with the same preview.
3. **Real sign-in** through the school's login system (Microsoft Entra ID).
4. **Saved exams** in a database, with answers protected.
5. **Testing with blind students** on the target laptops and voices.
6. **Math and diagrams**, support for braille displays (devices that show text as raised dots), and **offline voice**.

---

<!-- _class: lead -->

# Thank you

## Questions?

**VoiceExam** · Yassine Bouzid · Ayoub Eladlany · Kacem Lamhamdi
