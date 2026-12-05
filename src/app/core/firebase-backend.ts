import { Injectable, signal, untracked } from '@angular/core';
import { FirebaseApp, initializeApp } from 'firebase/app';
import { ReCaptchaEnterpriseProvider, initializeAppCheck } from 'firebase/app-check';
import { User as AuthUser, getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  initializeFirestore,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Backend, NewSession } from './backend';
import type { FirebaseChat } from './firebase-chat';
import { appCheckSiteKey, firebaseConfig } from './firebase-config';
import { ChatFeed, ChatRoom, Player, Session, User } from './models';
import { ParsedAnswer, ParsedPack, ParsedQuestion } from './parse-pack';
import { randomCode } from './local-backend';
import { reloadIfStale } from './stale';
import { stored } from './storage';

/** One batch stays well under Firestore's 10 MB request limit even when questions carry images. */
const BATCH_BYTES = 3_000_000;
const BATCH_DOCS = 200;

const DAY = 24 * 60 * 60 * 1000;
/** How long data is kept before the host's browser deletes it on a later visit. */
const SESSION_DAYS = 7;
const PACK_DAYS = 30;

/** How long to wait for the server's copy of our own record when measuring the clock. */
const STAMP_WAIT_MS = 8000;
/** After this many measurements the clock is left alone. */
const CLOCK_SAMPLES = 5;
/**
 * A measurement can be wrong by half its round trip. One that took longer than this — a write
 * that sat in the queue while the device was offline, say — tells too little to be used.
 */
const MAX_TRIP_MS = 5000;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Must run before anything talks to Firebase, so every request carries the proof. */
function withAppCheck(app: FirebaseApp): FirebaseApp {
  // The reCAPTCHA key is registered for the real site only. Local development goes without,
  // or — once App Check is enforced — with a debug token from the Firebase console, saved in
  // this browser:  localStorage.setItem('rsr:appcheck-debug', '<token>')
  if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    const debugToken = stored('rsr:appcheck-debug');
    if (!debugToken) return app;
    (self as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
  }
  try {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.error(err);
  }
  return app;
}

const toUser = (u: AuthUser | null): User | null => (u ? { uid: u.uid } : null);

const toPlayer = (uid: string, data: DocumentData): Player => ({
  uid,
  name: String(data['name'] ?? ''),
  joinedAt: millis(data['joinedAt']),
  lastSeen: millis(data['lastSeen']),
});

const millis = (value: unknown): number =>
  value instanceof Timestamp ? value.toMillis() : typeof value === 'number' ? value : Date.now();

/**
 * The real thing: Firebase Auth + Firestore.
 * Nobody has an account: each browser gets an anonymous identity that it keeps between visits.
 * Whoever uploads a pack owns it and hosts its sessions.
 * Security rules (firestore.rules) decide who may read and write what.
 */
@Injectable()
export class FirebaseBackend extends Backend {
  readonly isLocal = false;

  private readonly app = withAppCheck(initializeApp(firebaseConfig));
  private readonly auth = getAuth(this.app);
  private readonly db = initializeFirestore(this.app, { ignoreUndefinedProperties: true });

  private readonly _user = signal<User | null | undefined>(undefined);
  readonly user = this._user.asReadonly();

  /** Server clock minus this device's clock, in ms — from the quickest round trip so far. */
  private readonly offset = signal(0);
  readonly clockOffset = this.offset.asReadonly();
  private bestTrip = Infinity;
  private samples = 0;
  private readonly _clockSynced = signal(false);
  readonly clockSynced = this._clockSynced.asReadonly();
  /** Writes to our own record go one at a time, so each clock reading belongs to one write. */
  private stamping: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
    onAuthStateChanged(this.auth, (u) => this._user.set(toUser(u)));
  }

  // ── Sign-in ──────────────────────────────────────────────
  async signIn() {
    await this.auth.authStateReady();
    const user = this.auth.currentUser ?? (await signInAnonymously(this.auth)).user;
    this._user.set(toUser(user));
  }

  now() {
    return Date.now() + untracked(this.offset);
  }

  // ── Packs ────────────────────────────────────────────────
  async savePack(pack: ParsedPack, title: string, hostKey: string) {
    const ref = doc(collection(this.db, 'packs'));
    // the pack itself first: the rules check its owner before letting questions in
    await setDoc(ref, {
      ownerUid: this.uid,
      title,
      subtitle: pack.subtitle,
      authors: pack.authors,
      questionCount: pack.items.length,
      // only the hash is stored: the rules compare it with the key a recovering device presents
      keyHash: await sha256Hex(hostKey),
      createdAt: serverTimestamp(),
    });

    let batch = writeBatch(this.db);
    let bytes = 0;
    let docs = 0;
    const flush = async () => {
      if (!docs) return;
      await batch.commit();
      batch = writeBatch(this.db);
      bytes = 0;
      docs = 0;
    };
    // stored by position (1, 2, 3…), whatever numbers the file used
    for (const [i, { q, a }] of pack.items.entries()) {
      for (const [kind, data] of [
        ['questions', { ...q, n: i + 1 }],
        ['answers', a],
      ] as const) {
        const size = JSON.stringify(data).length;
        if (docs && (bytes + size > BATCH_BYTES || docs >= BATCH_DOCS)) await flush();
        batch.set(doc(ref, kind, String(i + 1)), data);
        bytes += size;
        docs++;
      }
    }
    await flush();
    return ref.id;
  }

  async getQuestion(packId: string, n: number) {
    const snap = await getDoc(doc(this.db, 'packs', packId, 'questions', String(n)));
    return snap.exists() ? (snap.data() as ParsedQuestion) : null;
  }

  async getAnswer(packId: string, n: number) {
    const snap = await getDoc(doc(this.db, 'packs', packId, 'answers', String(n)));
    return snap.exists() ? (snap.data() as ParsedAnswer) : null;
  }

  // ── Sessions ─────────────────────────────────────────────
  async createSession(input: NewSession) {
    const ref = doc(collection(this.db, 'sessions'));
    for (let attempt = 0; ; attempt++) {
      const code = randomCode();
      if ((await getDoc(doc(this.db, 'codes', code))).exists()) continue;
      const session: Session = {
        ...input,
        id: ref.id,
        hostUid: this.uid,
        code,
        timer: { enabled: true, seconds: 60 },
        status: 'lobby',
        chat: true,
        createdAt: this.now(),
        startedAt: null,
        endedAt: null,
        current: null,
      };
      const { id: _id, ...data } = session;
      await setDoc(ref, data);
      try {
        // codes can only be created, never overwritten — a clash with another host fails here
        await setDoc(doc(this.db, 'codes', code), { sessionId: ref.id });
        return session;
      } catch (err) {
        if (attempt >= 3) throw err;
      }
    }
  }

  async findSession(code: string) {
    const snap = await getDoc(doc(this.db, 'codes', code));
    return snap.exists() ? (snap.data()['sessionId'] as string) : null;
  }

  async getSession(id: string) {
    return this.toSession(await getDoc(doc(this.db, 'sessions', id)));
  }

  watchSession(id: string, cb: (s: Session | null) => void) {
    return onSnapshot(
      doc(this.db, 'sessions', id),
      (snap) => cb(this.toSession(snap)),
      (err) => console.error(err),
    );
  }

  async updateSession(id: string, patch: (s: Session) => Partial<Session> | null) {
    const ref = doc(this.db, 'sessions', id);
    await runTransaction(this.db, async (tx) => {
      const session = this.toSession(await tx.get(ref));
      if (!session) throw new Error('session not found');
      const changes = patch(session);
      if (!changes) return;
      const { id: _id, ...data } = changes;
      tx.update(ref, data as DocumentData);
    });
  }

  private toSession(snap: DocumentSnapshot): Session | null {
    return snap.exists() ? ({ ...snap.data(), id: snap.id } as Session) : null;
  }

  async claimHost(session: Session, hostKey: string) {
    // the rules accept this entry only if the key matches the pack; it then unlocks the takeover
    await setDoc(doc(this.db, 'packs', session.packId, 'keys', this.uid), { key: hostKey });
    await updateDoc(doc(this.db, 'sessions', session.id), { hostUid: this.uid });
  }

  async cleanUp() {
    const uid = this.uid;
    const now = this.now();
    const remove = async (refs: DocumentReference[]) => {
      for (let i = 0; i < refs.length; i += BATCH_DOCS) {
        const batch = writeBatch(this.db);
        refs.slice(i, i + BATCH_DOCS).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
    };

    const sessions = await getDocs(
      query(collection(this.db, 'sessions'), where('hostUid', '==', uid)),
    );
    const inUse = new Set<string>();
    for (const s of sessions.docs) {
      if (now - millis(s.data()['createdAt']) < SESSION_DAYS * DAY) {
        inUse.add(String(s.data()['packId']));
        continue;
      }
      const [players, media] = await Promise.all([
        getDocs(collection(s.ref, 'players')),
        getDocs(collection(s.ref, 'media')),
      ]);
      await remove([...players.docs, ...media.docs].map((d) => d.ref));
      // the code first: the rules look the session up to see whose code it is
      const code = s.data()['code'];
      if (typeof code === 'string') await deleteDoc(doc(this.db, 'codes', code)).catch(() => {});
      await deleteDoc(s.ref);
    }

    const packs = await getDocs(query(collection(this.db, 'packs'), where('ownerUid', '==', uid)));
    for (const p of packs.docs) {
      if (inUse.has(p.id) || now - millis(p.data()['createdAt']) < PACK_DAYS * DAY) continue;
      // questions and answers are numbered 1…n, so they can go without being downloaded first
      const count = Number(p.data()['questionCount']) || 0;
      const refs: DocumentReference[] = (await getDocs(collection(p.ref, 'keys'))).docs.map(
        (d) => d.ref,
      );
      for (let n = 1; n <= count; n++)
        refs.push(doc(p.ref, 'questions', String(n)), doc(p.ref, 'answers', String(n)));
      await remove(refs);
      await deleteDoc(p.ref);
    }
  }

  // ── Media ────────────────────────────────────────────────
  async setMedia(sessionId: string, key: string, image: string) {
    await setDoc(doc(this.db, 'sessions', sessionId, 'media', key), { image });
  }

  async getMedia(sessionId: string, key: string) {
    const snap = await getDoc(doc(this.db, 'sessions', sessionId, 'media', key));
    return snap.exists() ? (snap.data()['image'] as string) : null;
  }

  async clearMedia(sessionId: string) {
    const all = await getDocs(collection(this.db, 'sessions', sessionId, 'media'));
    await Promise.all(all.docs.map((d) => deleteDoc(d.ref)));
  }

  // ── Players ──────────────────────────────────────────────
  async join(sessionId: string, name: string) {
    const ref = this.playerRef(sessionId);
    const existing = await getDoc(ref);
    await this.stamp(ref, () =>
      setDoc(
        ref,
        {
          name,
          lastSeen: serverTimestamp(),
          ...(existing.exists() ? {} : { joinedAt: serverTimestamp() }),
        },
        { merge: true },
      ),
    );
  }

  async heartbeat(sessionId: string) {
    const ref = this.playerRef(sessionId);
    await this.stamp(ref, () => updateDoc(ref, { lastSeen: serverTimestamp() }));
  }

  async leave(sessionId: string) {
    await deleteDoc(this.playerRef(sessionId));
  }

  async removePlayer(sessionId: string, uid: string) {
    await deleteDoc(doc(this.db, 'sessions', sessionId, 'players', uid));
  }

  watchPlayers(sessionId: string, cb: (players: Player[]) => void) {
    return onSnapshot(
      collection(this.db, 'sessions', sessionId, 'players'),
      (snap) =>
        cb(
          snap.docs
            .map((d) => toPlayer(d.id, d.data({ serverTimestamps: 'estimate' })))
            .sort((a, b) => a.joinedAt - b.joinedAt),
        ),
      (err) => console.error(err),
    );
  }

  watchPlayer(sessionId: string, uid: string, cb: (p: Player | null) => void) {
    return onSnapshot(
      doc(this.db, 'sessions', sessionId, 'players', uid),
      (snap) =>
        cb(snap.exists() ? toPlayer(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
      (err) => console.error(err),
    );
  }

  // ── Chat ─────────────────────────────────────────────────
  private chatLoading?: Promise<FirebaseChat>;

  /** The chat has a database and a library of its own; both are fetched when a session first needs them. */
  private chat(): Promise<FirebaseChat> {
    if (!this.app.options.databaseURL)
      return Promise.reject(new Error('no chat database in the Firebase config'));
    return (this.chatLoading ??= import('./firebase-chat').then(
      // its rooms go at the age their sessions do
      (m) => new m.FirebaseChat(this.app, () => this.now() - SESSION_DAYS * DAY),
      (err) => {
        this.chatLoading = undefined;
        throw err;
      },
    ));
  }

  watchChat(room: ChatRoom, feed: ChatFeed) {
    let stopped = false;
    let stop = () => {};
    this.chat().then(
      (chat) => {
        if (!stopped) stop = chat.watch(room, feed);
      },
      (err) => reloadIfStale(err) || console.warn(err),
    );
    return () => {
      stopped = true;
      stop();
    };
  }

  async openChat(room: ChatRoom, open: boolean) {
    await (await this.chat()).open(room, open);
  }

  async sendChat(room: ChatRoom, name: string, text: string) {
    await (await this.chat()).send(room, this.uid, name, text);
  }

  async deleteChatMessage(room: ChatRoom, id: string) {
    await (await this.chat()).remove(room, id);
  }

  async muteInChat(room: ChatRoom, uid: string, muted: boolean, drop: string[] = []) {
    await (await this.chat()).mute(room, uid, muted, drop);
  }

  /**
   * Writes our own record, whose "last seen" the server stamps with its own time. Comparing that
   * stamp with this device's clock at the middle of the round trip gives the offset that keeps
   * every timer in step. A quicker round trip later on gives a better reading and replaces it.
   */
  private stamp(ref: DocumentReference, write: () => Promise<void>): Promise<void> {
    const run = async () => {
      const sent = Date.now();
      await write();
      const trip = Date.now() - sent;
      if (trip > MAX_TRIP_MS || trip >= this.bestTrip || this.samples >= CLOCK_SAMPLES) return;
      const stamped = await this.serverStamp(ref);
      if (stamped === null) return;
      this.samples++;
      this.bestTrip = trip;
      // both at once: whoever sees "measured" must already be counting with the measured time
      this.offset.set(stamped - (sent + trip / 2));
      this._clockSynced.set(true);
    };
    const done = this.stamping.then(run, run);
    this.stamping = done.catch(() => {});
    return done;
  }

  /**
   * The time the server put on our record. Right after a write the browser still shows its own
   * guess on top of the server's copy; this waits for the copy that really came from the server.
   */
  private serverStamp(ref: DocumentReference): Promise<number | null> {
    return new Promise((resolve) => {
      let stop = () => {};
      const done = (value: number | null) => {
        clearTimeout(timer);
        stop();
        resolve(value);
      };
      const timer = setTimeout(() => done(null), STAMP_WAIT_MS);
      stop = onSnapshot(
        ref,
        { includeMetadataChanges: true },
        (snap) => {
          if (snap.metadata.hasPendingWrites || snap.metadata.fromCache) return;
          const lastSeen = snap.data()?.['lastSeen'];
          done(lastSeen instanceof Timestamp ? lastSeen.toMillis() : null);
        },
        () => done(null),
      );
    });
  }

  private playerRef(sessionId: string) {
    return doc(this.db, 'sessions', sessionId, 'players', this.uid);
  }

  private get uid(): string {
    const uid = this.auth.currentUser?.uid;
    if (!uid) throw new Error('not signed in');
    return uid;
  }
}
