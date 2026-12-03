# რა? სად? როდის? — build plan

How the game works: the host uploads a question pack, creates a session and shares a code. Everyone sees the same screen. Only the host can start the timer, show the answer and move to the next question. No chat, no answer submission, no scoring.

Design and data model: `docs/handoff/HANDOFF.md`. Where this plan differs from the handoff, this plan wins (see "Decisions").

## Status

| # | Step | Status |
|---|---|---|
| 1 | Project scaffold + pack parser + tests | done |
| 2 | Design tokens + upload and review screen + KA/EN texts | done |
| 3 | Backend layer + local demo mode | done |
| 4 | Join, lobby, waiting room | done |
| 5 | Game screen + host bar + timer | done |
| 6 | End screen | done |
| 7 | Firebase: real backend, rules, sign-in | done — no accounts: host and players are anonymous, the host just enters a name |
| 8 | Presence, errors, polish | done |
| 9 | Deploy | done — https://rasadrodis.online (also https://rasadrodis-aabb3.web.app) |

Each step ends with something you can open and try.

## Steps

### 1 · Scaffold + parser (done)
- Angular 22, no component library; `firebase`, `mammoth`, `qrcode` installed.
- `src/app/core/parse-pack.ts` — paragraphs → questions and answers, kept separate.
- `src/app/core/docx.ts` — reads the .docx, compresses images to WebP (browser only, untested so far).
- 14 tests pass against `fixtures/sample-pack.docx` (`npm test`). They check structure only and never print question or answer text.

### 2 · Tokens + upload and review (done)
- All texts live in `src/app/i18n/ka.json` and `en.json`; KA / EN switch in the header.
- `fixtures/demo-pack.docx` — a made-up 12-question pack for trying the app (`node scripts/make-demo-pack.cjs` rebuilds it).
- "სესიის შექმნა" is visible but disabled until step 4.
- Global CSS with the handoff's colours, fonts and shapes.
- `/host`: dropzone, format guide, parsed question list.
- Everything hidden by default (grey bars); one switch "ყველაფრის ჩვენება" reveals it.
- Warnings (no answer, numbering gap, empty question, oversized image), filter, pack name, "სესიის შექმნა".
- States: empty dropzone, `.doc` uploaded, no questions found.
- **Try it:** drop the sample pack and see 48 rows with no warnings.

### 3 · Backend layer + local demo mode (done)
- `src/app/core/backend.ts` is the interface; `local-backend.ts` is demo mode. Each browser tab is a separate person.
- One small interface for everything the app stores: packs, sessions, codes, players, images.
- A local implementation (browser storage, synced across tabs) so the whole game runs without Firebase.
- **Try it:** nothing visible yet; it is what steps 4–6 run on.

### 4 · Join, lobby, waiting room (done)
- The QR code is already in the lobby. "თამაშის დაწყება" works and publishes question 1; until step 5 everyone just sees "თამაში დაიწყო."
- `/` — enter code and name. A small "host a game" link goes to `/host`.
- `/s/CODE` — one route for everything after joining.
- Host lobby: code, invite link, copy button, timer switch (45 / 60 / 90 s), live player list, "თამაშის დაწყება".
- Player waiting room: animated ring, rule chips, player count.
- **Try it:** host in one tab, two players in other tabs, see them appear in the lobby.

### 5 · Game screen + host bar + timer
- One screen for everyone: question number, text, handout (text or image), progress bar.
- Minute ring with countdown; turns orange in the last 10 s.
- Host bar: start timer · show answer · next · back.
- Answer shows automatically at 0, or when the host clicks.
- Phone layout (timer as a bottom bar, answer under the question).
- **Try it:** play the sample pack across three tabs.

### 6 · End screen
- "თამაში დასრულდა." with question count, player count, duration.
- Host: "სხვა პაკეტი" and "ახალი სესია" (same pack, new code).

### 7 · Firebase (needs you — see "Missing")
- Firestore implementation of the step-3 interface.
- Google sign-in for the host, anonymous sign-in for players.
- Security rules: answers readable only by the pack owner; players get an answer only after reveal.
- **Try it:** two different devices over the internet.

### 8 · Presence, errors, polish
- Heartbeat; "host offline" banner; offline players fade from the lobby.
- Error states: wrong code, game already ended, empty or too-long name.
- QR code in the lobby.
- Keep the host's timer running when their tab is in the background.
- Compare every screen against the design files.

### 9 · Deploy
- Firebase Hosting, with the invite link pointing at the live domain.

## Decisions (where I differ from the handoff)

| Topic | Decision |
|---|---|
| Stack | Angular, plain CSS, plain Firebase SDK (no PrimeNG, no AngularFire) |
| Routes | `/` join · `/host` upload · `/s/CODE` lobby, game and end. No `/packs/:id`, no `/packs/:id/new-session` |
| Saving packs | A pack is saved when you create a session. The "შენახვა" button is dropped |
| Lobby before start | No question is published until the host starts (handoff would leak question 1) |
| Review while hidden | Handout thumbnails are hidden too |
| Back button | Restores the previous question's text and clears the timer |
| Timer ring at 45 / 90 s | Long "last 10 s" ticks and the idle number follow the chosen duration |
| Host in the player list | Yes, counted, named from the Google account (cut to 24 characters) |
| Player count on End | Everyone who joined |
| Question with no answer | Reveal shows "პასუხი ფაილში არ იყო" |
| Long answers | Third size tier for answers over 40 characters |
| Phone | Game screen scrolls; answer scrolls into view on reveal; host bar shrinks to icons |
| Join / waiting on desktop | Same layout, centred column |
| Cleanup | Session images are deleted when the game ends |
| Reader notes | Whole-line `[…]` without a handout label is a note for the reader and is never shown |

## Missing

**From you**
1. **Firebase project** (step 7). Create one at console.firebase.google.com, enable Firestore, Google sign-in and Anonymous sign-in, and give me the web app config. Free Spark plan is enough.
2. **Domain** (step 9): the default `*.web.app` address, or your own.
3. **Check Q17** of the sample pack: its first line is a bracketed italic note that I hide as a reader note. Confirm that is right.
4. **Git**: the folder is not a git repository. Say if you want one.

**Not designed — I'll build from the existing style**
- Host sign-in screen, empty dropzone, error messages, host-offline banner.
- Host bar on phone; join and waiting screens on desktop.
- Answer image placement, multiple sources, question author line.

**Can't be done on this machine**
- Firebase emulator tests for the security rules (needs Java). The rules will be tested against the real project instead.

**Known limits**
- If the host's laptop sleeps, the automatic answer reveal waits until it wakes.
- A question written as `2. text` on one line directly after numbered sources is read as a source. A number on its own line always works.
- `.doc` files are not supported: re-save as `.docx` in Word.
- Question numbers made with Word's automatic numbering (instead of typed `1.`) are not detected.

## Out of scope
Chat, answer submission, scoring, pack list, session list, in-app question editing, rounds and breaks.

## Firebase status

- Project `rasadrodis-aabb3`; config in `src/app/core/firebase-config.ts`, backend in `src/app/core/firebase-backend.ts`.
- Rules live in `firestore.rules`. Publish them in the Firebase console (Firestore → Rules) or with `npx firebase-tools deploy --only firestore:rules`.
- `node scripts/check-firebase.mjs` checks that sign-in and the rules are live.
- Demo mode (data stays in the browser): open any page with `?demo=1`; `?demo=0` turns it off.
- Deploy: `npx ng build` then `npx firebase-tools deploy --only hosting,firestore:rules`.

## Audit (after step 9)

A full pass over features, layout (320–2560 px, KA/EN), security rules and leftovers. Fixed: questions are stored by position so a numbering gap cannot strand a game; the parser can no longer put an answer into the published question (soft line breaks, a picture in the answer paragraph, an unclosed handout bracket); images that cannot be read or stored are dropped with a warning; tighter Firestore rules; automatic reveal retries politely and reports failure; no join-form flash on reload; narrow-phone overflows; accessibility of the timer, code and host bar. Added: README, favicon, app icons, link preview, web manifest, caching and security headers.

## After the audit

- **Host recovery**: a host link (`/s/CODE#host=KEY`) moves control of the game to another device. Key made at upload, only its hash stored; rules in `firestore.rules` (`keys`, second session `update` rule).
- **Cleanup**: on creating a session the host's browser deletes its own sessions older than 7 days and packs older than 30 days. Firestore's own TTL needs billing, so it is not used.
- **Reader notes** on the host bar, **sound signal** at 10 s and 0 s, screens kept awake during the game.
- **Tests**: `e2e/game.cjs` (whole game in a browser, demo mode), `scripts/check-rules.mjs` (rules against the real project), CI in `.github/workflows/ci.yml`.
- **Security**: API key restricted to the site's addresses; App Check (reCAPTCHA Enterprise) wired in — to be enforced for Firestore in the console once the metrics show verified requests; CSP, HSTS and permissions policy in `firebase.json`. Custom domain: rasadrodis.online.
- **Duplets / triplets** are played part by part, each on its own share of the timer (`splitBlitz` in `parse-pack.ts`, `nextPart` in the store). Parts not yet reached stay in the private pack.
