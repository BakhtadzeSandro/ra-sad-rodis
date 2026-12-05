// Tries the security rules against the real Firebase project: what must be refused is refused,
// what the app needs is allowed. Uses three throw-away anonymous accounts and made-up data,
// and deletes what it created.
// usage: npm run check:rules      (after: npx firebase-tools deploy --only firestore:rules,database)
import { createHash, randomBytes } from 'node:crypto';
import { appCheckNote, config, withAppCheck } from './firebase-node.mjs';
import { deleteApp, initializeApp, setLogLevel as quiet } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  setLogLevel,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  child,
  endAt,
  get,
  getDatabase,
  goOffline,
  limitToLast,
  orderByChild,
  push,
  query as chatQuery,
  ref,
  remove,
  serverTimestamp as chatNow,
  set,
  update,
} from 'firebase/database';

// every refusal below would otherwise be logged by the library as an error
setLogLevel('silent');
quiet('silent');

let failed = 0;
const report = (name, pass, detail = '') => {
  if (!pass) failed++;
  console.log(`${pass ? 'OK  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const denied = async (name, work) => {
  try {
    await work();
    report(name, false, 'was allowed');
  } catch (err) {
    // the two databases word it differently
    const refused = /permission.denied/i.test(`${err.code} ${err.message}`);
    report(name, refused, refused ? '' : (err.code ?? err.message));
  }
};
const allowed = async (name, work) => {
  try {
    await work();
    report(name, true);
  } catch (err) {
    report(name, false, err.code ?? String(err));
  }
};

const person = async (name) => {
  const app = withAppCheck(initializeApp(config, name));
  const { user } = await signInAnonymously(getAuth(app));
  return {
    app,
    uid: user.uid,
    db: getFirestore(app),
    chat: config.databaseURL && getDatabase(app),
  };
};
console.log(appCheckNote);
const host = await person('host');
const other = await person('other');
const rescue = await person('rescue');

const stamp = serverTimestamp;
const player = (extra = {}) => ({ name: 'x', joinedAt: stamp(), lastSeen: stamp(), ...extra });
const hostKey = randomBytes(16).toString('hex');
const keyHash = createHash('sha256').update(hostKey).digest('hex');
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from(randomBytes(6), (b) => alphabet[b % 32]).join('');

// ── a pack ──
const pack = doc(collection(host.db, 'packs'));
await setDoc(pack, {
  ownerUid: host.uid,
  title: 'rules check',
  questionCount: 2,
  keyHash,
  createdAt: stamp(),
});
const batch = writeBatch(host.db);
for (const n of [1, 2]) {
  batch.set(doc(pack, 'questions', String(n)), { n, text: `test question ${n}` });
  batch.set(doc(pack, 'answers', String(n)), { answer: `test answer ${n}`, sources: [] });
}
await batch.commit();
const packOf = (who) => doc(who.db, 'packs', pack.id);

await denied('a stranger cannot read the pack', () => getDoc(packOf(other)));
await denied('a stranger cannot read a question', () =>
  getDoc(doc(packOf(other), 'questions', '1')),
);
await denied('a stranger cannot read an answer', () => getDoc(doc(packOf(other), 'answers', '1')));
await denied('a stranger cannot list the answers', () =>
  getDocs(collection(packOf(other), 'answers')),
);
await denied('nobody can list all packs', () => getDocs(collection(other.db, 'packs')));

// ── a session ──
const session = doc(collection(host.db, 'sessions'));
const code = newCode();
const base = {
  packId: pack.id,
  title: 'Rules check',
  total: 2,
  handoutCount: 0,
  timer: { enabled: true, seconds: 60 },
  status: 'lobby',
  createdAt: Date.now(),
  startedAt: null,
  endedAt: null,
  current: null,
};
await setDoc(session, { ...base, hostUid: host.uid, code });
await setDoc(doc(host.db, 'codes', code), { sessionId: session.id });
await setDoc(doc(session, 'players', host.uid), player());
const sessionOf = (who) => doc(who.db, 'sessions', session.id);

await denied('a stranger cannot change the session', () =>
  updateDoc(sessionOf(other), { status: 'ended' }),
);
await denied('a stranger cannot repoint the code', () =>
  setDoc(doc(other.db, 'codes', code), { sessionId: 'x' }),
);
await denied('a stranger cannot delete the code', () => deleteDoc(doc(other.db, 'codes', code)));
await denied('a stranger cannot write media', () =>
  setDoc(doc(sessionOf(other), 'media', 'q1'), { image: 'x' }),
);
await denied('nobody can list all sessions', () => getDocs(collection(other.db, 'sessions')));
await denied("a stranger cannot list someone else's sessions", () =>
  getDocs(query(collection(other.db, 'sessions'), where('hostUid', '==', host.uid))),
);
await allowed('a host can list their own sessions', () =>
  getDocs(query(collection(host.db, 'sessions'), where('hostUid', '==', host.uid))),
);
await allowed('a host can list their own packs', () =>
  getDocs(query(collection(host.db, 'packs'), where('ownerUid', '==', host.uid))),
);

const mine = doc(sessionOf(other), 'players', other.uid);
await denied('a player entry cannot carry extra data', () =>
  setDoc(mine, player({ junk: 'y'.repeat(1000) })),
);
await denied('a player cannot fake the join time', () =>
  setDoc(mine, player({ joinedAt: Timestamp.fromMillis(0) })),
);
await denied('a player cannot fake being online in the future', () =>
  setDoc(mine, player({ lastSeen: Timestamp.fromMillis(Date.now() + 9e9) })),
);
await denied('a player cannot use a 25-character name', () =>
  setDoc(mine, player({ name: 'x'.repeat(25) })),
);
await denied('nobody can join a session that does not exist', () =>
  setDoc(doc(other.db, 'sessions', 'no-such-session', 'players', other.uid), player()),
);
await denied("nobody can write into another player's entry", () =>
  setDoc(doc(sessionOf(other), 'players', host.uid), player()),
);
await allowed('a player can join', () => setDoc(mine, player()));
await denied("a session cannot be made from someone else's pack", () =>
  setDoc(doc(collection(other.db, 'sessions')), { ...base, hostUid: other.uid, code: newCode() }),
);
await denied('a session cannot be created already running', () =>
  setDoc(doc(collection(host.db, 'sessions')), {
    ...base,
    hostUid: host.uid,
    code: newCode(),
    status: 'live',
  }),
);
await denied('the host cannot hand the session to someone else', () =>
  updateDoc(session, { hostUid: other.uid }),
);
await denied('a malformed invite code is refused', () =>
  setDoc(doc(host.db, 'codes', 'abc'), { sessionId: session.id }),
);

// ── host recovery ──
const keyOf = (who, uid = who.uid) => doc(packOf(who), 'keys', uid);
await denied('a wrong host key is refused', () => setDoc(keyOf(other), { key: '0'.repeat(32) }));
await denied('taking a session over needs the host key', () =>
  updateDoc(sessionOf(other), { hostUid: other.uid }),
);
await denied('a key cannot be filed under someone else', () =>
  setDoc(keyOf(rescue, other.uid), { key: hostKey }),
);
await allowed('the right host key is accepted', () => setDoc(keyOf(rescue), { key: hostKey }));
await denied('a stored key cannot be read back', () => getDoc(keyOf(rescue)));
await denied('stored keys cannot be listed by a stranger', () =>
  getDocs(collection(packOf(other), 'keys')),
);
await denied('a takeover cannot change anything else', () =>
  updateDoc(sessionOf(rescue), { hostUid: rescue.uid, status: 'ended' }),
);
await allowed('the key holder takes the session over', () =>
  updateDoc(sessionOf(rescue), { hostUid: rescue.uid }),
);
await denied('the previous device has lost control', () => updateDoc(session, { status: 'live' }));
await allowed('the new host can read a question', () =>
  getDoc(doc(packOf(rescue), 'questions', '1')),
);
await allowed('the new host can read an answer', () => getDoc(doc(packOf(rescue), 'answers', '1')));
await denied('the new host cannot rewrite the pack', () =>
  setDoc(doc(packOf(rescue), 'answers', '1'), { answer: 'changed', sources: [] }),
);
await allowed('the new host runs the game', () => updateDoc(sessionOf(rescue), { status: 'live' }));
const second = doc(collection(rescue.db, 'sessions'));
await allowed('the new host can start another session with the pack', () =>
  setDoc(second, { ...base, hostUid: rescue.uid, code: newCode() }),
);

// ── the chat (Realtime Database, database.rules.json) ──
if (!config.databaseURL) console.log('SKIP the chat — no databaseURL in the Firebase config');
else {
  const pause = () => new Promise((resolve) => setTimeout(resolve, 2200));
  const roomOf = (who, id = session.id) => ref(who.chat, `chats/${host.uid}/${id}`);
  const room = roomOf(host);
  /** A message the way the app sends it: together with the writer's "last message" time. */
  const say = (who, message = {}, base = roomOf(who)) =>
    update(base, {
      [`messages/${push(child(base, 'messages')).key}`]: {
        uid: who.uid,
        name: 'x',
        text: 'hello',
        at: chatNow(),
        ...message,
      },
      [`last/${who.uid}`]: chatNow(),
    });

  await denied("nobody makes a room under someone else's id", () =>
    set(roomOf(other, 'not-mine'), { at: chatNow(), open: true }),
  );
  await denied('nobody writes into a room that does not exist', () => say(other));
  await denied('a room cannot be made with a false date', () =>
    set(roomOf(host, 'backdated'), { at: 0, open: true }),
  );
  await allowed('the host makes the room', () => set(room, { at: chatNow(), open: true }));
  await denied('a room takes nothing but chat data', () => update(room, { junk: 'x' }));
  await denied('the date of a room cannot be changed later', () => set(child(room, 'at'), 1));

  await allowed('a player sends a message', () => say(other));
  const first = Object.keys(
    (await get(chatQuery(child(room, 'messages'), limitToLast(5)))).val(),
  )[0];
  await denied('not a second one straight away', () => say(other));
  await pause();
  await denied('a message must come with its "last message" time', () =>
    set(push(child(roomOf(other), 'messages')), {
      uid: other.uid,
      name: 'x',
      text: 'no stamp',
      at: chatNow(),
    }),
  );
  await denied("nobody writes under someone else's id", () => say(other, { uid: host.uid }));
  await denied('a message over 200 characters is refused', () =>
    say(other, { text: 'x'.repeat(201) }),
  );
  await denied('an empty message is refused', () => say(other, { text: '' }));
  await denied('a name over 24 characters is refused', () => say(other, { name: 'x'.repeat(25) }));
  await denied('a message cannot carry extra data', () => say(other, { junk: 'y'.repeat(1000) }));
  await denied('a message cannot carry a false time', () => say(other, { at: 0 }));
  await allowed('two seconds later the next message goes through', () => say(other));
  await denied('a message cannot be rewritten', () =>
    set(child(roomOf(other), `messages/${first}/text`), 'changed'),
  );
  await denied('a player cannot delete a message', () =>
    remove(child(roomOf(other), `messages/${first}`)),
  );
  await denied('a player cannot reset their own waiting time', () =>
    remove(child(roomOf(other), `last/${other.uid}`)),
  );
  await denied('a player cannot shut the room', () => set(child(roomOf(other), 'open'), false));
  await denied('a player cannot silence anyone', () =>
    set(child(roomOf(other), `muted/${host.uid}`), true),
  );
  await allowed('anyone in the game reads the latest messages', () =>
    get(chatQuery(child(roomOf(other), 'messages'), limitToLast(200))),
  );
  await denied('the whole history cannot be downloaded at once', () =>
    get(child(roomOf(other), 'messages')),
  );
  await denied("nobody lists someone else's rooms", () =>
    get(ref(other.chat, `chats/${host.uid}`)),
  );

  await allowed('the host shuts the room (a question is being played)', () =>
    set(child(room, 'open'), false),
  );
  await pause();
  await denied('a shut room takes no messages', () => say(other));
  await denied('…not from the host either', () => say(host));
  await allowed('the host opens it again', () => set(child(room, 'open'), true));
  await allowed('the host writes too', () => say(host));
  await allowed('the host silences someone and removes their messages', () =>
    update(room, { [`muted/${other.uid}`]: true, [`messages/${first}`]: null }),
  );
  await denied('someone silenced cannot write', () => say(other));
  await allowed('the host lets them write again', () => remove(child(room, `muted/${other.uid}`)));
  await allowed('…and they can', () => say(other));
  await allowed('the host finds their own old rooms', async () => {
    const mine = chatQuery(
      ref(host.chat, `chats/${host.uid}`),
      orderByChild('at'),
      endAt(Date.now() + 60_000),
    );
    if (!(await get(mine)).hasChild(session.id)) throw new Error('the room is not listed');
  });
  await denied('the device that took the game over does not own the old room', () =>
    remove(roomOf(rescue)),
  );
  await allowed('the host deletes the room', () => remove(room));
  for (const who of [host, other, rescue]) goOffline(who.chat);
}

// ── cleaning up, the way the app does it ──
await allowed('the host removes players', async () => {
  for (const d of (await getDocs(collection(sessionOf(rescue), 'players'))).docs)
    await deleteDoc(d.ref);
});
await allowed('the host frees the invite code', () => deleteDoc(doc(rescue.db, 'codes', code)));
await allowed('the host deletes the sessions', async () => {
  await deleteDoc(sessionOf(rescue));
  await deleteDoc(second);
});
await allowed('the pack owner deletes the pack', async () => {
  for (const d of (await getDocs(collection(pack, 'keys'))).docs) await deleteDoc(d.ref);
  for (const n of [1, 2]) {
    await deleteDoc(doc(pack, 'questions', String(n)));
    await deleteDoc(doc(pack, 'answers', String(n)));
  }
  await deleteDoc(pack);
});

await Promise.all([host, other, rescue].map((p) => deleteApp(p.app)));
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
