import { Injectable, signal } from '@angular/core';
import { Backend, NewSession, Unsubscribe } from './backend';
import {
  CHAT_GAP_MS,
  CHAT_HISTORY,
  CHAT_TEXT_MAX,
  CODE_ALPHABET,
  CODE_LENGTH,
  ChatFeed,
  ChatMessage,
  ChatRoom,
  NAME_MAX,
  Player,
  Session,
  User,
} from './models';
import { ParsedAnswer, ParsedPack, ParsedQuestion } from './parse-pack';

const P = 'rsr:';
const DAY = 24 * 60 * 60 * 1000;

const randomId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);
const chatKey = (room: ChatRoom) => `chat:${room.sessionId}:${room.hostUid}:`;

export function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** One id per tab, so several tabs of one browser act as several people. */
function tabUid(): string {
  let uid = sessionStorage.getItem(P + 'uid');
  if (!uid) {
    uid = randomId();
    sessionStorage.setItem(P + 'uid', uid);
  }
  return uid;
}

/**
 * Demo mode: everything lives in localStorage and syncs between tabs of the same browser
 * through `storage` events. No accounts, no network — and no secrecy between tabs.
 */
@Injectable()
export class LocalBackend extends Backend {
  readonly isLocal = true;
  readonly user = signal<User | null | undefined>({
    uid: tabUid(),
  }).asReadonly();

  /** Every tab shares this device's clock: there is nothing to line up. */
  readonly clockSynced = signal(true).asReadonly();
  readonly clockOffset = signal(0).asReadonly();

  private readonly listeners = new Map<string, Set<() => void>>();

  constructor() {
    super();
    addEventListener('storage', (e) => e.key && this.emit(e.key));
    this.collectGarbage();
  }

  async signIn() {}

  now() {
    return Date.now();
  }

  // ── Packs ────────────────────────────────────────────────
  async savePack(pack: ParsedPack, title: string, hostKey: string) {
    const id = randomId();
    this.write(`pack:${id}`, { ownerUid: this.uid, title, hostKey, createdAt: Date.now() });
    // stored by position (1, 2, 3…), whatever numbers the file used
    pack.items.forEach(({ q, a }, i) => {
      this.write(`q:${id}:${i + 1}`, { ...q, n: i + 1 });
      this.write(`a:${id}:${i + 1}`, a);
    });
    return id;
  }

  async getQuestion(packId: string, n: number) {
    return this.read<ParsedQuestion>(`q:${packId}:${n}`);
  }

  async getAnswer(packId: string, n: number) {
    return this.read<ParsedAnswer>(`a:${packId}:${n}`);
  }

  // ── Sessions ─────────────────────────────────────────────
  async createSession(input: NewSession) {
    let code = randomCode();
    while (this.read(`code:${code}`)) code = randomCode();
    const session: Session = {
      ...input,
      id: randomId(),
      hostUid: this.uid,
      code,
      timer: { enabled: true, seconds: 60 },
      status: 'lobby',
      chat: true,
      createdAt: Date.now(),
      startedAt: null,
      endedAt: null,
      current: null,
    };
    this.write(`session:${session.id}`, session);
    this.write(`code:${code}`, session.id);
    return session;
  }

  async findSession(code: string) {
    return this.read<string>(`code:${code}`);
  }

  async getSession(id: string) {
    return this.read<Session>(`session:${id}`);
  }

  watchSession(id: string, cb: (s: Session | null) => void) {
    return this.watch(`session:${id}`, () => cb(this.read<Session>(`session:${id}`)));
  }

  async updateSession(id: string, patch: (s: Session) => Partial<Session> | null) {
    const session = this.read<Session>(`session:${id}`);
    if (!session) throw new Error('session not found');
    if (session.hostUid !== this.uid) throw new Error('only the host can change the session');
    const changes = patch(session);
    if (changes) this.write(`session:${id}`, { ...session, ...changes });
  }

  async claimHost(session: Session, hostKey: string) {
    const pack = this.read<{ hostKey?: string }>(`pack:${session.packId}`);
    if (!pack?.hostKey || pack.hostKey !== hostKey) throw new Error('wrong host key');
    const fresh = this.read<Session>(`session:${session.id}`);
    if (!fresh) throw new Error('session not found');
    this.write(`session:${session.id}`, { ...fresh, hostUid: this.uid });
  }

  async cleanUp() {
    this.collectGarbage();
  }

  // ── Media ────────────────────────────────────────────────
  async setMedia(sessionId: string, key: string, image: string) {
    this.write(`media:${sessionId}:${key}`, image);
  }

  async getMedia(sessionId: string, key: string) {
    return this.read<string>(`media:${sessionId}:${key}`);
  }

  async clearMedia(sessionId: string) {
    this.removePrefix(`media:${sessionId}:`);
  }

  // ── Players ──────────────────────────────────────────────
  async join(sessionId: string, name: string) {
    const key = `player:${sessionId}:${this.uid}`;
    const now = Date.now();
    const existing = this.read<Player>(key);
    this.write(key, { uid: this.uid, name, joinedAt: existing?.joinedAt ?? now, lastSeen: now });
  }

  async heartbeat(sessionId: string) {
    const key = `player:${sessionId}:${this.uid}`;
    const me = this.read<Player>(key);
    if (me) this.write(key, { ...me, lastSeen: Date.now() });
  }

  async leave(sessionId: string) {
    this.remove(`player:${sessionId}:${this.uid}`);
  }

  async removePlayer(sessionId: string, uid: string) {
    if (this.read<Session>(`session:${sessionId}`)?.hostUid !== this.uid)
      throw new Error('only the host can remove a player');
    this.remove(`player:${sessionId}:${uid}`);
  }

  watchPlayers(sessionId: string, cb: (players: Player[]) => void) {
    const prefix = `player:${sessionId}:`;
    return this.watch(prefix, () =>
      cb(
        this.keys(prefix)
          .map((k) => this.read<Player>(k))
          .filter((p): p is Player => !!p)
          .sort((a, b) => a.joinedAt - b.joinedAt),
      ),
    );
  }

  watchPlayer(sessionId: string, uid: string, cb: (p: Player | null) => void) {
    const key = `player:${sessionId}:${uid}`;
    return this.watch(key, () => cb(this.read<Player>(key)));
  }

  // ── Chat ─────────────────────────────────────────────────
  // The same limits the database rules set for the real chat, so the demo behaves like it.
  watchChat(room: ChatRoom, feed: ChatFeed) {
    const base = chatKey(room);
    feed.connected(true);
    return this.watch(base, () => {
      feed.open(this.read<{ open: boolean }>(base + 'room')?.open ?? null);
      feed.muted(this.keys(base + 'muted:').map((k) => k.slice(base.length + 'muted:'.length)));
      feed.messages(
        this.keys(base + 'm:')
          .sort()
          .slice(-CHAT_HISTORY)
          .map((k) => this.read<ChatMessage>(k))
          .filter((m): m is ChatMessage => !!m),
      );
    });
  }

  async openChat(room: ChatRoom, open: boolean) {
    this.requireChatHost(room);
    const key = chatKey(room) + 'room';
    this.write(key, { at: this.read<{ at: number }>(key)?.at ?? Date.now(), open });
  }

  async sendChat(room: ChatRoom, name: string, text: string) {
    const base = chatKey(room);
    const now = Date.now();
    const last = this.read<number>(`${base}last:${this.uid}`);
    const refused =
      this.read<{ open: boolean }>(base + 'room')?.open !== true ||
      this.read(`${base}muted:${this.uid}`) !== null ||
      (last !== null && now - last < CHAT_GAP_MS) ||
      !text ||
      text.length > CHAT_TEXT_MAX ||
      !name ||
      name.length > NAME_MAX;
    if (refused) throw new Error('the chat refused the message');
    // ids sort by time, like the real database's
    const id = now.toString(36).padStart(9, '0') + randomId().slice(0, 6);
    this.write(`${base}last:${this.uid}`, now);
    this.write(`${base}m:${id}`, { id, uid: this.uid, name, text, at: now });
  }

  async deleteChatMessage(room: ChatRoom, id: string) {
    this.requireChatHost(room);
    this.remove(`${chatKey(room)}m:${id}`);
  }

  async muteInChat(room: ChatRoom, uid: string, muted: boolean, drop: string[] = []) {
    this.requireChatHost(room);
    const base = chatKey(room);
    for (const id of drop) this.remove(`${base}m:${id}`);
    if (muted) this.write(`${base}muted:${uid}`, true);
    else this.remove(`${base}muted:${uid}`);
  }

  private requireChatHost(room: ChatRoom) {
    if (room.hostUid !== this.uid) throw new Error('only the host manages the chat');
  }

  // ── Storage plumbing ─────────────────────────────────────
  private get uid() {
    return this.user()!.uid;
  }

  private read<T>(key: string): T | null {
    const raw = localStorage.getItem(P + key);
    return raw === null ? null : (JSON.parse(raw) as T);
  }

  private write(key: string, value: unknown) {
    localStorage.setItem(P + key, JSON.stringify(value));
    this.emit(P + key);
  }

  private remove(key: string) {
    localStorage.removeItem(P + key);
    this.emit(P + key);
  }

  /** Keys (without the app prefix) that start with `prefix`. */
  private keys(prefix: string): string[] {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith(P + prefix)) out.push(k.slice(P.length));
    }
    return out;
  }

  private removePrefix(prefix: string) {
    for (const k of this.keys(prefix)) this.remove(k);
  }

  /** Calls `run` now and whenever a key starting with `prefix` changes, in this tab or another. */
  private watch(prefix: string, run: () => void): Unsubscribe {
    const key = P + prefix;
    const set = this.listeners.get(key) ?? new Set();
    this.listeners.set(key, set);
    set.add(run);
    queueMicrotask(() => set.has(run) && run());
    return () => set.delete(run);
  }

  private emit(fullKey: string) {
    for (const [prefix, set] of this.listeners) {
      if (fullKey.startsWith(prefix)) set.forEach((run) => run());
    }
  }

  /** Demo data is disposable: drop sessions and packs older than a day. */
  private collectGarbage() {
    const cutoff = Date.now() - DAY;
    for (const k of this.keys('session:')) {
      const s = this.read<Session>(k);
      if (!s || s.createdAt > cutoff) continue;
      this.remove(k);
      this.remove(`code:${s.code}`);
      this.removePrefix(`player:${s.id}:`);
      this.removePrefix(`media:${s.id}:`);
      this.removePrefix(`chat:${s.id}:`);
    }
    for (const k of this.keys('pack:')) {
      const pack = this.read<{ createdAt: number }>(k);
      if (pack && pack.createdAt > cutoff) continue;
      const id = k.slice('pack:'.length);
      this.remove(k);
      this.removePrefix(`q:${id}:`);
      this.removePrefix(`a:${id}:`);
    }
  }
}
