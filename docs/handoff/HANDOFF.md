# რა? სად? როდის? — online game · design handoff (v2)

A website for playing რა? სად? როდის? (What? Where? When?) together online. The admin uploads a question pack (.docx), creates a session and invites people with a code or link. Everyone — the admin included — sees the same screen at the same time. The admin also gets a small control bar: start the timer, show the answer, go to the next question, finish the game.

Players discuss on their own voice call (Discord / Meet). The site has **no chat, no answer submission and no scoring**. That was decided on purpose.

**The admin is also a player.** Nothing in the app may show the admin a question or an answer before the other players see it — except behind an explicit "show everything" switch on the upload page.

---

## How to read this folder

| Path | What it is |
|---|---|
| `design/*.dc.html` | Design-canvas sources for each screen. **Reference only — not runnable.** The inline `style="…"` values are exact (colors, sizes, spacing, radii), and the Georgian copy is final. `{{x}}` are template holes, `<sc-for>` / `<sc-if>` are loops / conditionals, `<x-dc>` / `<helmet>` / `support.js` are canvas runtime — don't port them. The `<script type="text/x-dc">` blocks hold demo logic; `Host.dc.html` has the phase state machine and timer. |
| `fixtures/sample-pack.docx` | A real pack (48 questions, 2 embedded images), converted from .doc. Use it for parser tests. **It contains the answers** — the owner may play this pack, so never print its answers in UI demos, test output or logs. |

The question texts inside the design files are made-up demo content.

---

## Screens

| # | File | Screen | Who |
|---|---|---|---|
| 1 | `Main.dc.html` | Pack upload and review | admin |
| 2 | `Lobby.dc.html` | Session lobby (invite + settings) | admin |
| 3 | `Host.dc.html` | Game screen **+ host bar** | admin |
| 4 | `Screen.dc.html` | Game screen | players |
| 5 | `End.dc.html` | Game over (+ host bar for the admin) | everyone |
| 6 | `Join.dc.html` | Join with code + name (phone) | players |
| 7 | `Waiting.dc.html` | Waiting for the host to start (phone) | players |
| 8 | `Phone.dc.html` | Game screen at phone width | players |

**Screens 3, 4 and 8 are one component.** The game screen is identical for everyone. The host bar renders only when `auth.uid === session.hostUid`, and the layout is responsive down to phone width. The same applies to screen 5 (End) and its host bar.

The app has **no navigation menu** in v1: no pack list and no session list. The flow is upload → review → create session → lobby → game → end.

### 1 · Pack upload and review
- Left column: dropzone (accepts `.docx`; for `.doc`, show the re-save hint), then a "how the file should look" guide.
- Right column: the parsed question list. Each row shows the number, chips for the fields found and warnings. Rows can expand, and show an image thumbnail when there's a handout image.
- **Hidden by default: question texts, handouts, answers, comments and sources.** Hidden text is drawn as grey placeholder bars, with "კითხვის ტექსტი დამალულია" (question text hidden) for screen readers. A handout shows only its type ("დასარიგებელი მასალა · ტექსტი"). The number, field chips and warnings are enough to check that a pack parsed correctly.
- One switch, **"ყველაფრის ჩვენება"** (show everything), reveals everything on this page only. It starts off on every visit.
- Don't fetch `answers/*` until the switch is turned on.
- Warnings: e.g. "პასუხი ვერ მოიძებნა" (no answer found). **There is no in-app editing in v1**: the action is "თავიდან ატვირთვა" (re-upload), and the message tells the admin to fix the Word file.
- Footer: pack name (prefill it from the file's header) and "სესიის შექმნა" (create session).

### 2 · Lobby
- A 6-character invite code (no 0/O/1/I), an invite link `/s/CODE`, a QR code and a copy button.
- **Timer switch** (default on) plus a duration picker (45 / 60 / 90 s). On: the host starts the countdown on each question, and **when it reaches 0 the answer is revealed to everyone automatically**. Off: no countdown; the host reveals manually.
- A live list of joined players (newest highlighted) and a "თამაშის დაწყება" (start game) button.

### 3/4/8 · Game screen
- Header: wordmark, session name, `კითხვა N / total`.
- Progress segments: one per question (use gap 2 for ~48 questions).
- Question column: a huge number, the question text, and the handout (paper sheet for text, or an image).
- Side column (hidden when the timer is off and the answer isn't shown yet):
  - phase `question` / `timer`: the minute ring with the countdown
  - phase `answer`: the amber answer panel (answer, ჩათვლა, comment, sources, answer image)
- Phone: number 80px, text 18px, answer panel inline under the handout, timer as a bottom bar with a 72px ring.

### Host bar (screens 3 and 5)
A sticky bottom bar: "წამყვანი" (host) pill · contextual hint · "ეს ზოლი მხოლოდ შენ გიჩანს" (only you can see this bar) · buttons. Disable the buttons while a write is in flight.

| Phase | Timer on | Timer off |
|---|---|---|
| `question` | **წუთის დაწყება** (start minute, primary) · პასუხის ჩვენება (show answer) · წინა (back) | **პასუხის ჩვენება** (primary) · წინა |
| `timer` | პასუხის ჩვენება ახლავე (show answer now) · წინა — the hint counts down "პასუხი ავტომატურად გამოჩნდება N წამში" (answer shows automatically in N s) | — |
| `answer` | **შემდეგი კითხვა →** (next question, primary) · წინა | same |
| `answer`, **last question** | **თამაშის დასრულება** (finish game, primary) · წინა — hint "ეს ბოლო კითხვა იყო — დაასრულე თამაში." (that was the last question — finish the game) | same |

The host **never sees the answer before the others** — there is no host-only answer panel.

### 5 · End
- Everyone sees "თამაში დასრულდა." (game over) with the pack name, a thanks line with the pack authors (from the file header), and three stats: questions, players, duration in minutes (`endedAt − startedAt`).
- Players see "ეს ფანჯარა შეგიძლია დახურო." (you can close this window).
- Host bar: "სხვა პაკეტი" (another pack → upload) · **"ახალი სესია"** (new session with the same pack → lobby).

### 7 · Waiting (players, after joining)
- Session name and an idle minute ring with the question count in the middle. A single amber highlight runs around the ring as a loading animation: per-tick CSS animation with staggered negative delays. Respect `prefers-reduced-motion` — no animation then.
- "ელოდები წამყვანს" (waiting for the host), plus a line that the screen will change by itself.
- Rule chips taken from the session settings: "60 წამი", "პასუხი ავტომატურად". When the timer is off, show "ტაიმერის გარეშე" (no timer) instead.
- Bottom panel: player count, an avatar stack (you first, in amber; then up to 6 more; then `+N`), "შემოხვედი როგორც {name}" (you joined as {name}), and a "გასვლა" (leave) link in the header.
- It switches to the game screen automatically when `status` becomes `live`.

### Small states with no separate design
Build these from the existing tokens and components:

| State | Copy |
|---|---|
| Admin sign-in | Wordmark + one button "შესვლა Google-ით" (sign in with Google) |
| Empty dropzone | "ჩააგდე .docx ფაილი აქ" (drop a .docx file here) · button "ფაილის არჩევა" (choose file) · hint "გაქვს .doc? Word-ში გახსენი და შეინახე როგორც .docx" (have a .doc? open it in Word and save it as .docx) |
| .doc uploaded | "ეს .doc ფაილია. Word-ში გახსენი და შეინახე როგორც .docx." (this is a .doc file; open it in Word and save it as .docx) |
| No questions found | "ფაილში კითხვები ვერ ვიპოვეთ. შეამოწმე, რომ ნომრები ცალკე ხაზზეა: „1.“, „2.“…" (no questions found; check that the numbers are on their own lines) |
| Wrong code | "კოდი ვერ მოიძებნა. შეამოწმე და სცადე თავიდან." (code not found; check it and try again) |
| Session already ended | "ეს თამაში უკვე დასრულდა." (this game has already ended) |
| Empty name / too long | "ჩაწერე სახელი." (enter a name) / "სახელი მაქსიმუმ 24 სიმბოლოა." (24 characters max) |
| Host offline (banner on the game and waiting screens) | "წამყვანი დროებით გაითიშა — ველოდებით…" (the host is temporarily offline — waiting…) |

---

## Game state machine

```
lobby ──(host: start game)──▶ live, question 1
question ──(host: start, timer on)──▶ timer ──(0 s, automatic)──▶ answer
   │                                    │                            │
   └──────(host: show answer)───────────┴────────────────────────────┘
answer ──(host: next)──▶ question (n+1)
answer, n = total ──(host: finish)──▶ ended
any ──(host: back)──▶ question (n-1)
```

---

## Architecture — no custom backend

**Firebase**: Auth (Google for the admin, anonymous for players), Firestore and Hosting. All of this works on the free Spark plan. Cloud Storage for Firebase requires the Blaze plan, so on Spark store images inside Firestore docs (compressed WebP, max ~1280px, ideally under 300 KB).

**The host's browser is the "game server".** It reads the private pack and publishes the public state at each step. Security rules enforce who can read what.

### Data model

```ts
// ── PRIVATE: only the pack owner ─────────────────────────────
packs/{packId} {
  ownerUid: string; title: string; subtitle?: string; authors?: string;
  questionCount: number; createdAt: Timestamp;
}
packs/{packId}/questions/{n} {           // NO answers in here
  n: number;
  text: string;                          // keep line breaks (render with white-space: pre-line)
  handoutText?: string;
  handoutImage?: string;                 // data URL (WebP)
  readerNote?: string;                   // never displayed
}
packs/{packId}/answers/{n} {             // fetched only at reveal time (or when "show everything" is on)
  answer: string; accepted?: string; comment?: string;
  sources: string[]; author?: string;
  answerImage?: string;                  // image found after "პასუხი:"
}

// ── PUBLIC: signed-in users can `get`; only the host writes ──
codes/{CODE} { sessionId: string }

sessions/{sessionId} {
  hostUid: string; packId: string; title: string; authors?: string; code: string;
  timer: { enabled: boolean; seconds: 45 | 60 | 90 };
  status: 'lobby' | 'live' | 'ended';
  startedAt: Timestamp | null; endedAt: Timestamp | null;
  total: number;
  current: {
    n: number;
    phase: 'question' | 'timer' | 'answer';
    timerStartedAt: Timestamp | null;    // serverTimestamp()
    question: { text: string; handoutText?: string; hasHandoutImage: boolean };
    answer: null | { answer: string; accepted?: string; comment?: string;
                     sources: string[]; author?: string; hasImage: boolean };  // set ONLY on reveal
  };
}
sessions/{sessionId}/media/{id}          // id = "q{n}" (handout, written when question n starts)
                                         //      "a{n}" (answer image, written ON REVEAL only)
  { image: string }                      // data URL
sessions/{sessionId}/players/{uid} { name: string; joinedAt: Timestamp; lastSeen: Timestamp }
```

**Why it's split this way**
- **Answers live only in `packs/{id}/answers/{n}`.** The host's browser fetches an answer at the moment of reveal and copies it into `current.answer`. Players never receive future questions or unrevealed answers, so DevTools can't leak them. Even the host's own client doesn't hold all the answers in memory.
- **Images live outside the session doc.** Every phase change re-sends `sessions/{id}` to every player, so a 300 KB image in it would be re-sent each time. Players fetch `media/q{n}` once when `current.question.hasHandoutImage` is true, and `media/a{n}` only after reveal.

### Security rules

```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function signedIn() { return request.auth != null; }
    function isPackOwner(packId) {
      return get(/databases/$(db)/documents/packs/$(packId)).data.ownerUid == request.auth.uid;
    }
    function isHost(sid) {
      return get(/databases/$(db)/documents/sessions/$(sid)).data.hostUid == request.auth.uid;
    }

    match /packs/{packId} {
      allow create: if signedIn() && request.resource.data.ownerUid == request.auth.uid;
      allow read, update, delete: if signedIn() && resource.data.ownerUid == request.auth.uid;
      match /questions/{n} { allow read, write: if signedIn() && isPackOwner(packId); }
      match /answers/{n}   { allow read, write: if signedIn() && isPackOwner(packId); }
    }

    // get only — no listing/enumeration of codes or sessions
    match /codes/{code} {
      allow get: if signedIn();
      allow create: if signedIn()
        && request.resource.data.keys().hasOnly(['sessionId'])
        && isHost(request.resource.data.sessionId);
    }

    match /sessions/{sid} {
      allow get: if signedIn();
      allow create: if signedIn() && request.resource.data.hostUid == request.auth.uid;
      allow update, delete: if signedIn() && resource.data.hostUid == request.auth.uid;

      match /media/{id} {
        allow get: if signedIn();
        allow write: if signedIn() && isHost(sid);
      }
      match /players/{uid} {
        allow read: if signedIn();                       // lobby/waiting list for this session
        allow create, update: if signedIn() && request.auth.uid == uid
          && request.resource.data.name is string
          && request.resource.data.name.size() >= 1
          && request.resource.data.name.size() <= 24;
        allow delete: if signedIn() && (request.auth.uid == uid || isHost(sid));
      }
    }
  }
}
```

### Host writes are conditional (transactions)
Every host action checks the current question number and phase before writing. That way a double-click, two host tabs, or the auto-reveal firing at the same moment as a manual reveal can't skip a question or write twice.

```ts
async function hostAction(
  sessionRef: DocumentReference,
  expect: { n: number; phases: Phase[] },
  build: (tx: Transaction, cur: Current) => Promise<Partial<Session> | null>,
) {
  return runTransaction(db, async (tx) => {
    const cur = (await tx.get(sessionRef)).data()!.current as Current;
    if (cur.n !== expect.n || !expect.phases.includes(cur.phase)) return; // already moved on — no-op
    const patch = await build(tx, cur);
    if (patch) tx.update(sessionRef, patch);
  });
}
```

| Action | Expect | Writes |
|---|---|---|
| start game | `status: 'lobby'` | `status: 'live'`, `startedAt`, question 1 (write `media/q1` first if needed) |
| start timer | `(n, ['question'])` | `phase: 'timer'`, `timerStartedAt: serverTimestamp()` |
| reveal (manual **and** automatic) | `(n, ['question','timer'])` | read `answers/{n}` inside the tx → `phase: 'answer'`, `current.answer` (+ write `media/a{n}` if there's an image) |
| next | `(n, ['answer'])`, n < total | `n+1`, `phase: 'question'`, new `question`, `answer: null`, `timerStartedAt: null` (write `media/q{n+1}` first) |
| back | `(n, any)`, n > 1 | `n-1`, `phase: 'question'`, `answer: null` |
| finish | `(total, ['answer'])` | `status: 'ended'`, `endedAt: serverTimestamp()` |

### Timer sync
- On start, the host writes `timerStartedAt: serverTimestamp()`.
- Read snapshots with **`snap.data({ serverTimestamps: 'estimate' })`**. Otherwise the host's own local snapshot has `timerStartedAt = null` until the server confirms, and their ring flickers. AngularFire's `docData()` doesn't pass this option, so wrap `onSnapshot` in an Observable for the session doc.
- Every client computes `remaining = seconds − floor((Date.now() + serverOffset − timerStartedAt) / 1000)`.
- `serverOffset`: when joining, write `players/{uid}.lastSeen = serverTimestamp()`. When the confirmed snapshot comes back (`!snap.metadata.hasPendingWrites`), `serverOffset = lastSeen.toMillis() − Date.now()`.
- **Auto-reveal:** when `remaining <= 0` and the phase is still `timer`, the host client runs the reveal action — the transaction makes it safe to race with a manual click. Players show `0` / "დრო ამოიწურა" (time's up) until the reveal arrives.

### Presence
- Each client writes `players/{uid}.lastSeen = serverTimestamp()` **every 30 s while the tab is visible**, and once on `visibilitychange` → visible. A player is online if `now − lastSeen < 75 s`. Offline players fade out of the lobby/waiting list.
- The host is also a player doc. If the host's `lastSeen` is older than 75 s, players show the "host offline" banner.
- **Watch the read cost.** Every heartbeat triggers a read for every listener, so N players all listening to the full players list costs about N² reads. That's fine in the lobby (a few minutes). **During the game, players listen only to the host's player doc**, not the whole list. Rough cost: 15 players, 48 questions, about 2 hours → well under 10k reads, against a free quota of 50k per day.

---

## .docx reader

Use **mammoth.js** in the browser: `convertToHtml` with `convertImage` returning data URLs. Then walk the resulting top-level paragraphs **in order**, keeping text and images together. Accept only `.docx`; for `.doc` show the re-save hint.

Rules, derived from `fixtures/sample-pack.docx`:

1. **Header** (everything before question 1): the first non-empty line is the title (e.g. league name), the second is the subtitle (round + date). `ავტორები:` gives the authors and may wrap to the next line. Ignore the rest (thanks etc.).
2. **New question:** a paragraph that is exactly `N.` (number, dot, optional whitespace; `19. ` occurs) where **N = previous + 1** (the first is 1).
   - A same-line form `N. text` counts only if N = previous + 1 **and** the current field isn't `წყარო` — sources are sometimes numbered `1. …`, `2. …`.
3. **Fields** — a paragraph starting with one of these labels:
   `პასუხი:` · `ჩათვლა:` · `კომენტარი:` · `წყარო:` · `ავტორი:` / `კითხვის ავტორი:`
   - Text after the colon starts the field. Following paragraphs without a label **append** to the current field.
   - `წყარო:` is often empty on its own line, with URLs on the following lines — one per line, sometimes numbered.
   - `ჩათვლა` (accepted alternatives) and `ავტორი` are optional; `კომენტარი` is missing on some questions.
   - Trim whitespace; keep trailing dots.
4. **Question body** (paragraphs before `პასუხი:`):
   - `დასარიგებელი მასალა` (colon optional) marks a handout. The handout is the following `[ … ]` bracket (it may span several paragraphs until `]`) **or** the next image. The label can also sit inside the bracket: `[დასარიგებელი მასალა: … ]`. A question body can consist only of the handout (as in sample Q36).
   - Reader notes go to `readerNote` and are not shown: bracketed paragraphs starting with `[გაფრთხილება` and paragraphs starting with `მითითება წამკითხველ`.
   - `ტრიპლეტი` questions have sub-lines `ა.` `ბ.` `გ.` — keep the line breaks.
   - Lines like `ყურადღება, შეკითხვაში ცვლილებაა.` (attention, the question was changed) stay in the text.
   - Inline brackets inside a sentence (pronunciation hints like `Ghost Watch-ის [გოუსთ ვოჩის]`) stay in the text.
5. **Images:** an image before `პასუხი:` → `handoutImage`. An image after `პასუხი:` → `answerImage`, shown with the answer. The sample has one of each (Q9 handout, Q24 answer).
6. **Warnings** for the review page: no answer, a gap in numbering, empty body with no handout, oversized image.

Write the parser as a pure TS function, `parsePack(paragraphs) => Pack`, which returns questions and answers separately. Unit-test it against the fixture: 48 questions; Q9 has a handout image; Q24 has an answer image; Q15 has `accepted`; Q26 sources don't split the question. **The tests must assert on structure, never print answer text.**

---

## Design tokens

**Colors**

| Token | Hex | Use |
|---|---|---|
| bg | `#131211` | page |
| panel | `#1B1A18` | cards, host bar |
| panel-2 | `#23211E` | chips, list items |
| line | `#2C2A26` | dividers, upcoming segments, hidden-text bars, idle waiting ring |
| line-2 | `#34312C` / `#3A3733` | borders, inputs |
| line-3 | `#4A463F` | dashed / secondary borders, idle ring |
| text | `#F1ECE3` | primary text |
| text-2 | `#D8D1C5` | secondary text |
| muted | `#A39C90` | labels, hints |
| faint | `#8E887D` | lowest text (≥ 4.5:1 on bg) |
| accent | `#F2B33D` | primary buttons, numbers, answer panel, finished segments on End |
| accent-hover | `#FFD27A` | link hover |
| on-accent | `#131211` | text on amber |
| on-accent-label | `#5A4210` | labels on amber |
| on-accent-muted | `#3B2C0B` | sources on amber |
| hot | `#FF6A3D` | last 10 s, live dot |
| hot-text | `#FF8A66` | warnings text |
| paper | `#F4F1EA` | handout sheet, doc preview |
| ink | `#191816` | text on paper |
| paper-label | `#6B655B` | labels on paper |
| paper-mark | `#A8620F` | the dashed "?" box on paper |
| highlighter | `#F6D27E` | keyword highlights in the format guide |
| ring-spent | `#2A2825` | spent ticks |
| seg-done | `#5A554D` | finished question segments |

**Type** — load from Google Fonts:
`https://fonts.googleapis.com/css2?family=Noto+Sans+Georgian:wdth,wght@62.5..100,100..900&family=Noto+Sans:wdth,wght@62.5..100,100..900&family=JetBrains+Mono:wght@400..700&display=swap`

- Body: `'Noto Sans Georgian', 'Noto Sans', system-ui, sans-serif`, 16px / 1.5.
- Display numbers: weight 900, `font-stretch: 62.5%`, line-height ~0.76 (question number 200px desktop / 80px phone; End title `clamp(64px, 11vw, 168px)`).
- Headings: weight 800, `font-stretch: 68–70%` (H1 60px; wordmark 22–26px, with the `?` marks in accent).
- Labels: 12–13px, weight 600–700, letter-spacing 0.08–0.12em, `text-transform: uppercase` (renders as Georgian Mtavruli).
- Mono (`JetBrains Mono`): codes, timer digits (`font-variant-numeric: tabular-nums`), file names, `N / total`.
- Game screen question text: 34px / 1.45, max-width 30em. Answer: 76px (46px if longer than 16 characters), weight 900, stretch 68%. Comment: 19px / 1.55.

**Shape:** buttons radius 10–12, height ≥ 44 (host bar 52); panels radius 16; answer panel 20; paper 4 with shadow `0 30px 60px -30px rgba(0,0,0,.9)`. No gradients, no emoji, no left-border accent cards.

---

## Signature components

**MinuteRing**
- 60 ticks, each absolutely positioned at the top centre and rotated `i × 6°` clockwise from 12 o'clock.
- `transform-origin` sits at the ring centre (desktop ring 360px → origin `2px 180px`; waiting 232px; phone 72px).
- Desktop ticks: 4×18px; ticks 50–59 are 4×30px, permanently marking the last 10 seconds.
- Colors: idle (question phase) `#4A463F`; spent `#2A2825`; remaining `#F2B33D`; remaining while ≤ 10 s `#FF6A3D`.
- Centre: digits (mono 120px / 700) plus a caption: "წამყვანი კითხულობს" (host is reading) / "განხილვის წუთი" (discussion minute) / "ბოლო 10 წამი" (last 10 s).
- For durations other than 60 s, spent ticks = `round(60 × elapsed / duration)`.
- **Waiting variant:** all ticks `#2C2A26`, each animated with `@keyframes { 0% amber → 15% #2C2A26 → 100% #2C2A26 }` over 3 s, `animation-delay: i×0.05 − 3 s`, which makes one amber highlight run clockwise.

**HandoutSheet** — a paper card with the caption "დასარიგებელი მასალა" (paper-label, 12px Mtavruli). Text handouts are large (58px on desktop); a `?` gap is drawn as a dashed `paper-mark` box. Image handouts use the image at max-width ~560px.

**AnswerPanel** — amber background. Label "პასუხი", then the answer, optional `ჩათვლა:` line, comment, and sources as links (top border `rgba(19,18,17,.22)`), plus the answer image if there is one.

**ProgressSegments** — one 4px segment per question, gap 4 (done / current / upcoming colours above). With ~48 questions, use gap 2. All amber on the End screen.

**HostBar** — a sticky bottom region with `role="region"` and an aria-label, shared by the game and End screens.

**SpoilerText** — grey bars (10px tall, radius 3, gap 10, widths ~90% / 40–70%) with visually hidden text for screen readers. Used on the review page.

---

## Suggested Angular structure
- Standalone components + signals; AngularFire for auth/queries, raw `onSnapshot` for the session doc (for the estimate option).
- Routes:
  - `/` — sign-in, then upload/review
  - `/packs/:id` — review
  - `/packs/:id/new-session` — lobby setup
  - `/s/:code` — join → waiting → game → end; the host sees the host bar on the same route
- Services:
  - `PackParserService` — pure, unit-tested
  - `SessionService` — Firestore reads/writes; host actions as transactions
  - `ClockService` — server offset plus a 1 s ticking signal
  - `PresenceService` — heartbeat plus online checks
- Build order:
  1. Parser + tests
  2. Upload/review (spoiler-safe)
  3. Auth + rules (test them with the Firestore emulator)
  4. Lobby + join + waiting
  5. Game screen + host bar + timer + auto-reveal
  6. End screen
  7. Presence + error states + QR

## Out of scope (decided)
- Chat, answer submission, scoring — players talk on their own call.
- `.doc` upload — show the re-save hint.
- Pack list and session list — no nav in v1.
- In-app question editing — fix the Word file and re-upload.
- Rounds / breaks — the pack doesn't mark rounds, and the host already controls the pace.
