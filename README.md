# რა? სად? როდის?

A website for playing **რა? სად? როდის?** (What? Where? When?) together online.
The host uploads a question pack, shares a code, and everyone sees the same screen at the same
time. The host reads the questions aloud — over a call or in the room — and controls the pace.

Live: https://rasadrodis.online

## How a game goes

1. **Host** opens `/host`, drops a `.docx` pack and checks the review screen (answers stay hidden
   unless the host chooses to show them). Someone without a pack can try the built-in sample one.
2. **Host** creates a session and gets a 6-character code, an invite link and a QR code — and a
   private **host link** to keep on another device, in case this one fails mid-game.
3. **Players** open the link (or type the code on the home page) and enter a name. No accounts.
4. **Host** starts the game. For each question: read it aloud → start the timer → the answer
   appears for everyone when the time runs out (or when the host shows it) → next question.
   Notes in the pack that are meant for the reader show on the host's screen only. A beep marks
   the last ten seconds and the end of the time (on the host's device; players can turn it on).
   **Space**, **Enter** or **→** do the next step (start the timer, next part, next question);
   they never show an answer while the clock runs and never end the game. The **⋯** menu stops a
   timer started by mistake, jumps to any question and ends the game early.
5. After the last question everyone sees the closing screen. The host can start another session
   with the same pack; players get a button that takes them straight into it.

There is no answer submission and no scoring — teams discuss and keep score themselves.

**Chat.** Every session has a text chat for the people in it, on unless the host switches it off
(in the lobby, or in the **⋯** menu during the game). It is open the whole time, so a question
can be talked over while it is played. Where teams compete, the host switches on **lock during
questions** (same two places): the chat is then shut from the moment a question appears until
its answer is shown, so nobody can type the answer for the other teams. Messages are one line,
up to 200 characters, one every two seconds per person. The host can delete a message or silence
someone (which also removes what they wrote). Swear words — Georgian, Georgian typed in Latin
letters, Russian, English — are replaced with asterisks. On wide screens the chat sits beside
the game. On phones and tablets it opens over the whole screen, and its header then shows what
the game is doing behind it: the question's number, the seconds left, and when the answer is
out. With the lock on it closes by itself when a question starts.

## Pack format

A Word file (`.docx`, up to 20 MB) in the usual ChGK layout:

```
Pack title
Subtitle (optional)
ავტორები: …

1.
Question text…
დასარიგებელი მასალა: [ text handout ]      ← or an image
პასუხი: …
ჩათვლა: …            (optional)
კომენტარი: …         (optional)
წყარო: …             (optional, several lines allowed)
ავტორი: …            (optional)

2.
…
```

- Every field label starts its own line. Other spellings people use are understood too
  (`პასუხი -`, `Answer:`, `Ответ:`, `კომენტარი.` …), and so are questions numbered as `1)`,
  `კითხვა 1`, `№1` or by Word's own numbered list.
- Questions are counted in the order they come. A pack that starts at 13, skips a number, repeats
  one or starts again from 1 in every tour is read as it stands; the review screen shows the
  number each question had in the file and flags the odd places.
- An image before `პასუხი:` is a handout; an image after it is shown with the answer. Several
  images in one question are put side by side.
- Lines starting with `მითითება წამკითხველ…` and whole-line `[…]` notes are notes for the reader:
  only the host sees them, on the control bar.
- **Duplets and triplets**: a question whose first line starts with `დუპლეტი`, `ტრიპლეტი` or
  `ბლიცი` and whose parts start with `ა.` `ბ.` `გ.` (or `1.` `2.` `3.`) is played part by part.
  Each part appears when the host gets to it and has its share of the time (30 s each for a
  duplet, 20 s for a triplet with a 60-second timer); the answers come after the last part.
- The review screen flags questions without an answer or with two, numbering gaps and repeats,
  empty questions and images that could not be used. `fixtures/demo-pack.docx` is a made-up pack that shows every case
  (rebuild it with `node scripts/make-demo-pack.cjs`). The site serves it as the sample pack on
  the upload page.

## How it works

- **Angular 22** (standalone components, signals, zoneless), plain CSS with design tokens in
  `src/styles.css`, no component library.
- **Typefaces** are served from the site itself: Noto Serif Georgian for headings and numbers,
  Noto Sans Georgian for text, JetBrains Mono for codes and the clock (all under the SIL Open
  Font License, installed from Fontsource).
- **Firebase**: anonymous sign-in, Firestore, Realtime Database (the chat only) and Hosting, all
  on the free Spark plan. There is no custom server.
- **The host's browser runs the game.** It reads the private pack and publishes one question at a
  time into the public session. An answer is fetched and published only at the moment it is
  revealed, so nobody — not even the host's own screen — holds it early.
- **Every device counts with the server's time.** Phones and PCs are often minutes off, so each
  device measures its clock against the server's when it joins (and again after a reload). Until
  it has, it shows no countdown and — if it is the host's — reveals nothing by itself.
- **Identity lives in the browser.** Whoever uploads a pack owns it and hosts its sessions from
  that browser. Reloading is fine. If the browser is lost mid-game, the **host link** moves
  control to another device: it carries a random key made at upload, of which the database keeps
  only a SHA-256 hash. The rules let a device that presents the matching key read that pack and
  take its sessions over; the previous device becomes an ordinary player.
- **Old data is removed by the host's browser.** Each time a host creates a session, their own
  sessions older than 7 days and packs older than 30 days are deleted. (Automatic expiry by
  Firestore itself needs a paid plan.) Data of a host who never returns stays.

### The chat

- **A database of its own.** Messages live in Firebase Realtime Database, not in Firestore.
  Firestore's free plan counts every read, and a chat is nothing but reads (20 people × 300
  messages is 6,000 of them); a busy chat, or someone flooding one, could use up the day's quota
  and stop every game. Realtime Database bills by size and traffic instead, and if its free
  limits are ever hit only the chat stops. `src/app/core/firebase-chat.ts` is all of it, fetched
  (with the library) when a session first shows a chat.
- **A room belongs to its host**: `chats/{host}/{session}`. That is how the rules tell the host
  apart without looking the session up, which this database cannot do. A device that takes the
  game over with the host link therefore starts a new, empty room, and everyone moves to it.
- **The lock is in the database.** With "lock during questions" on (`chatLock` in the session),
  the host's device keeps the room's `open` flag in step with the game, and the rules refuse
  messages to a room that is not open — whatever a browser sends. Every screen also locks itself
  from the state of the game, so nothing waits for that flag.
- **The word filter** (`chat-filter.ts`) runs in the browser, on what is sent and again on what
  is shown, names included — so a message from a modified browser is still starred out on
  everyone else's screen. English comes from the `obscenity` library; the Georgian and Russian
  lists are in the file. It catches the common words, not every spelling round them: the host's
  delete, silence and off switch are for the rest.
- **One line per device.** The free plan takes 100 devices connected to the chat at the same
  time, across all games. A device connects only while it is in a session whose chat is on.
- **Rooms are deleted** a week after they were made, when their host next hosts a game.

### Visit statistics

Visits and games are counted with Google Analytics (free); the numbers are on the **Analytics**
page of the Firebase console. `src/app/core/stats.ts` is all of it.

- **Page views.** Google's script reports every full page load by itself, with the page's
  address and tab title — so a game shows up as `/s/CODE` under its pack's title. Page changes
  inside the app are reported by the app in the same form. (If "Page changes based on browser
  history events" is ever switched on in the data stream's enhanced measurement, those would be
  counted twice — leave it off.)
- **Game events**, numbers only — no names, codes or pack titles: `pack_loaded`,
  `sample_loaded`, `game_created`, `game_joined`, `game_started`, `game_finished`,
  `game_stopped` (ended early from the host's menu). Demo games send none of them.
- **Not counted:** the dev server, automated browsers (the test scripts), and anyone who pressed
  "turn off" in the line at the bottom of the home and upload pages. That switch is remembered
  in the browser and removes Google's cookies.

### Who can read what (`firestore.rules`, `database.rules.json`)

| Data                              | Read                                           | Write                                                    |
| --------------------------------- | ---------------------------------------------- | -------------------------------------------------------- |
| `packs/{id}`                      | the uploader only                              | the uploader only                                        |
| `packs/{id}/questions`, `answers` | the uploader, or a device holding the host key | the uploader only                                        |
| `packs/{id}/keys/{uid}`           | nobody                                         | a device presenting the right host key, under its own id |
| `codes/{CODE}`                    | anyone who knows the code                      | created once by the session's host                       |
| `sessions/{id}`                   | anyone who has the id                          | its host only; a host-key holder may take it over        |
| `sessions/{id}/media/{q3,a3…}`    | anyone who has the session id                  | its host only                                            |
| `sessions/{id}/players/{uid}`     | anyone signed in                               | each player, their own entry; the host may remove one    |

The chat (Realtime Database):

| Data                                  | Read                                     | Write                                                                                                                                   |
| ------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `chats/{host}`                        | that host only (to find their old rooms) | —                                                                                                                                       |
| `chats/{host}/{session}`              | its host                                 | its host: makes, opens, shuts and deletes the room                                                                                      |
| `…/open`, `…/muted`                   | anyone signed in who has the room's ids  | the host only                                                                                                                           |
| `…/messages` (the latest 200 at most) | anyone signed in who has the room's ids  | anyone signed in, a new message under their own id — if the room is open, they are not silenced and 2 s have passed; deleting: the host |
| `…/last/{uid}`                        | the host                                 | each person their own, only together with a message                                                                                     |

A room's ids are the session's id and its host's id, both of which anyone with the invite code
can read — so the chat is exactly as private as the game: whoever has the code can follow it.

The Firebase config (see below) is a public identifier, not a secret — every visitor's browser
receives it. The rules above are what protect the data. On top of them:
the API key only works from the site's own addresses, App Check tells the real site apart from
scripts, and the hosting sends a strict content security policy (`firebase.json`).

## Project layout

```
src/app/
  core/        models, the Backend interface and its two implementations
               (firebase-backend, local-backend), session-store, the .docx parser
  pages/
    join/      home page: code + name
    host/      upload and review
    session/   /s/CODE — lobby, waiting room, game, host bar, end screen
  ui/          small shared pieces: minute ring, code input, answer panel, icons…
  i18n/        ka.json, en.json and the tiny translation service
e2e/           a whole game, and the chat, played in a real browser (demo mode)
scripts/       demo pack generator, checks against the real Firebase project
docs/handoff/  the original design handoff (spec + screen designs)
firestore.rules, database.rules.json, firebase.json   database rules and hosting config
```

## Development

```bash
npm install
npm start            # http://localhost:4200
npm test             # unit tests (parser, demo backend, code input, chat filter)
npm run build        # production build into dist/
npm run e2e          # builds, then plays a game and uses the chat in headless Chrome (needs Chrome)
```

**Firebase config.** `src/app/core/firebase-config.ts` — which Firebase project the app talks to
— is not in the repository. `npm install` creates it from `firebase-config.example.ts` when it is
missing; with those placeholders the app builds, the tests run and demo mode works. For the real
project, replace them: `npx firebase-tools apps:sdkconfig WEB` prints the values (`databaseURL`,
the chat's database, among them), and the App Check key is in the Firebase console (App Check →
Apps). A build made with the placeholders is refused at deploy.

**Demo mode** keeps all data in the browser instead of Firebase — useful for trying things out
without touching real data. Open any page with `?demo=1` to turn it on; it lasts as long as that
tab does (`?demo=0` turns it off), and every screen says "demo". Invite links made in demo mode
carry `?demo=1`, so they open the same demo game in a new tab — each tab of the same browser
counts as a separate person.

`node scripts/check-firebase.mjs` checks that anonymous sign-in works and the rules are live.
`npm run check:rules` tries the deployed rules against the real project with throw-away accounts
and made-up data (what must be refused, what must work), then deletes what it created.

**App Check.** The site proves to Firebase that requests come from it (reCAPTCHA Enterprise).
Once App Check is enforced for Firestore, anything that is not the deployed site needs a _debug
token_ (Firebase console → App Check → Apps → ⋮ → Manage debug tokens). It is a secret: never
commit it.

- Check scripts: `APPCHECK_DEBUG_TOKEN=<token> npm run check:rules`
  (PowerShell: `$env:APPCHECK_DEBUG_TOKEN='<token>'; npm run check:rules`).
- The app on localhost against the real database: run
  `localStorage.setItem('rsr:appcheck-debug', '<token>')` once in the browser console.
  Demo mode needs none of this.

Every push runs the unit tests, a build and the two browser tests on GitHub Actions
(`.github/workflows/ci.yml`).

## Deploy

```bash
npx firebase-tools login                                   # once
npm run build
npx firebase-tools deploy --only hosting,firestore:rules,database
```

`database` is the chat's rules (`database.rules.json`). A new Firebase project needs its
Realtime Database created once (console → Build → Realtime Database), in a European location.

## Known limits

- One image per question for the handout and one for the answer. An image that cannot be read or
  is still too large after compression is dropped and flagged on the review screen.
- Old packs and sessions are deleted only when their host comes back and creates another
  session (see above). The free plan holds 1 GB; a pack with a few images is typically well
  under 1 MB.
- The host link is as powerful as the host's browser: anyone who gets it can take the game over
  and read that pack's answers. It is shown only as a copy button, never on screen.
- The host's tab must stay open (it may be in the background) for the timer to reveal answers
  automatically.
- Anyone can create sessions from the site — there is no host allow-list.
- The chat takes 100 connected devices at a time on the free plan (all games together); the
  101st sees "no connection to the chat" and plays on without it. The chat's database holds 1 GB
  and serves 10 GB a month; a message is about 150 bytes.
- The chat has no moderation other than the host and the word filter, and someone removed from
  a game or silenced can come back under another name. Until App Check is enforced, a script
  can also write to the chat's database directly — within the rules above, and it can only ever
  fill the chat, not touch the games.
- A takeover starts a new chat room; what was written before stays in the old one, unseen.
