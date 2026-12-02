# რა? სად? როდის?

A website for playing **რა? სად? როდის?** (What? Where? When?) together online.
The host uploads a question pack, shares a code, and everyone sees the same screen at the same
time. The host reads the questions aloud — over a call or in the room — and controls the pace.

Live: https://rasadrodis-aabb3.web.app

## How a game goes

1. **Host** opens `/host`, drops a `.docx` pack and checks the review screen (answers stay hidden
   unless the host chooses to show them).
2. **Host** creates a session and gets a 6-character code, an invite link and a QR code.
3. **Players** open the link (or type the code on the home page) and enter a name. No accounts.
4. **Host** starts the game. For each question: read it aloud → start the timer → the answer
   appears for everyone when the time runs out (or when the host shows it) → next question.
5. After the last question everyone sees the closing screen. The host can start another session
   with the same pack; players get a button that takes them straight into it.

There is no chat, no answer submission and no scoring — teams discuss and keep score themselves.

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

- Every field label starts its own line.
- An image before `პასუხი:` is a handout; an image after it is shown with the answer.
- Lines starting with `მითითება წამკითხველ…` and whole-line `[…]` notes are notes for the reader
  and are never shown on screen.
- The review screen flags questions without an answer, numbering gaps, empty questions and images
  that could not be used. `fixtures/demo-pack.docx` is a made-up pack that shows every case
  (rebuild it with `node scripts/make-demo-pack.cjs`).

## How it works

- **Angular 22** (standalone components, signals, zoneless), plain CSS with design tokens in
  `src/styles.css`, no component library.
- **Firebase**: anonymous sign-in, Firestore and Hosting, all on the free Spark plan. There is no
  custom server.
- **The host's browser runs the game.** It reads the private pack and publishes one question at a
  time into the public session. An answer is fetched and published only at the moment it is
  revealed, so nobody — not even the host's own screen — holds it early.
- **Identity lives in the browser.** Whoever uploads a pack owns it and hosts its sessions from
  that browser. Reloading is fine; clearing browser data or switching device mid-game loses
  control of that session.

### Who can read what (`firestore.rules`)

| Data | Read | Write |
|---|---|---|
| `packs/{id}` + `questions`, `answers` | the uploader only | the uploader only |
| `codes/{CODE}` | anyone who knows the code | created once by the session's host |
| `sessions/{id}` | anyone who has the id | its host only |
| `sessions/{id}/media/{q3,a3…}` | anyone who has the session id | its host only |
| `sessions/{id}/players/{uid}` | anyone signed in | each player, their own entry only |

The Firebase config in `src/app/core/firebase-config.ts` is a public identifier, not a secret —
every visitor's browser receives it. The rules above are what protect the data.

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
docs/handoff/  the original design handoff (spec + screen designs)
firestore.rules, firebase.json   database rules and hosting config
```

## Development

```bash
npm install
npm start            # http://localhost:4200
npm test             # unit tests (parser, demo backend, code input)
npm run build        # production build into dist/
```

**Demo mode** keeps all data in the browser instead of Firebase — useful for trying things out
without touching real data. Open any page with `?demo=1` to turn it on and `?demo=0` to turn it
off. In demo mode each tab of the same browser counts as a separate person.

`node scripts/check-firebase.mjs` checks that anonymous sign-in works and the rules are live.

## Deploy

```bash
npx firebase-tools login                                   # once
npm run build
npx firebase-tools deploy --only hosting,firestore:rules
```

## Known limits

- One image per question for the handout and one for the answer. An image that cannot be read or
  is still too large after compression is dropped and flagged on the review screen.
- Finished games and uploaded packs are not deleted automatically. The free plan holds 1 GB; a
  pack with a few images is typically well under 1 MB.
- The host's tab must stay open (it may be in the background) for the timer to reveal answers
  automatically.
- Anyone can create sessions — there is no host allow-list.
