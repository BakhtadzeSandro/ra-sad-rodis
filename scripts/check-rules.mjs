// Tries the security rules against the real Firebase project: what must be refused is refused,
// what the app needs is allowed. Uses three throw-away anonymous accounts and made-up data,
// and deletes what it created.
// usage: npm run check:rules      (after: npx firebase-tools deploy --only firestore:rules)
import { createHash, randomBytes } from 'node:crypto';
import { deleteApp, initializeApp } from 'firebase/app';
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

const config = {
  apiKey: 'AIzaSyBk_U6RrYRutfEQqIF-uNWwz85ntk1NIfM',
  authDomain: 'rasadrodis-aabb3.firebaseapp.com',
  projectId: 'rasadrodis-aabb3',
  appId: '1:908059175756:web:66379e1a48575108263de9',
};

// every refusal below would otherwise be logged by the library as an error
setLogLevel('silent');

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
    report(
      name,
      err.code === 'permission-denied',
      err.code === 'permission-denied' ? '' : err.code,
    );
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
  const app = initializeApp(config, name);
  const { user } = await signInAnonymously(getAuth(app));
  return { app, uid: user.uid, db: getFirestore(app) };
};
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
