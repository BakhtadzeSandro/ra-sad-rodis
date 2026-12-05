import { FirebaseApp } from 'firebase/app';
import {
  Database,
  child,
  endAt,
  forceWebSockets,
  get,
  getDatabase,
  goOffline,
  goOnline,
  limitToLast,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { Unsubscribe } from './backend';
import { CHAT_HISTORY, ChatFeed, ChatMessage, ChatRoom } from './models';

/**
 * The real site's chat, in Firebase Realtime Database. It is a database of its own on purpose:
 * it bills by size, not by reads, so a busy chat — or someone flooding it — cannot use up the
 * free daily quota the game itself runs on. database.rules.json decides who may do what.
 *
 * A room sits under its host's id: `chats/{host}/{session}`. That is what lets the rules tell the
 * host from everyone else without looking the session up, which this database cannot do.
 */
export class FirebaseChat {
  private readonly db: Database;
  private holds = 0;
  /** Rooms known to exist, so opening and closing one does not ask every time. */
  private readonly made = new Set<string>();

  /**
   * @param tooOld rooms made before this moment are deleted when their host next makes one —
   *   by the server's clock, which the game keeps for its timer
   */
  constructor(
    app: FirebaseApp,
    private readonly tooOld: () => number,
  ) {
    // the other transport loads scripts from the database's address, which the site's security
    // policy does not allow — and every browser the site runs in has WebSockets
    forceWebSockets();
    this.db = getDatabase(app);
  }

  /** The free plan takes 100 devices on the line at once, so the line is held only while needed. */
  private hold(): () => void {
    if (this.holds++ === 0) goOnline(this.db);
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      if (--this.holds === 0) goOffline(this.db);
    };
  }

  private at(room: ChatRoom) {
    return ref(this.db, `chats/${room.hostUid}/${room.sessionId}`);
  }

  watch(room: ChatRoom, feed: ChatFeed): Unsubscribe {
    const release = this.hold();
    const base = this.at(room);
    const failed = (err: Error) => console.warn('chat:', err.message);
    const stops = [
      onValue(ref(this.db, '.info/connected'), (s) => feed.connected(s.val() === true)),
      onValue(
        child(base, 'open'),
        (s) => feed.open(typeof s.val() === 'boolean' ? (s.val() as boolean) : null),
        failed,
      ),
      onValue(child(base, 'muted'), (s) => feed.muted(Object.keys(s.val() ?? {})), failed),
      onValue(
        query(child(base, 'messages'), limitToLast(CHAT_HISTORY)),
        (s) => {
          const list: ChatMessage[] = [];
          s.forEach((m) => {
            const v = m.val() as Partial<Record<keyof ChatMessage, unknown>> | null;
            if (!v || !m.key) return;
            list.push({
              id: m.key,
              uid: String(v.uid ?? ''),
              name: String(v.name ?? ''),
              text: String(v.text ?? ''),
              at: Number(v.at) || Date.now(),
            });
          });
          feed.messages(list);
        },
        failed,
      ),
    ];
    return () => {
      stops.forEach((stop) => stop());
      release();
    };
  }

  async open(room: ChatRoom, open: boolean) {
    const base = this.at(room);
    const id = `${room.hostUid}/${room.sessionId}`;
    if (this.made.has(id) || (await get(child(base, 'at'))).exists())
      await set(child(base, 'open'), open);
    else {
      await set(base, { at: serverTimestamp(), open });
      // a new room means a new game: the moment to clear this host's forgotten ones away
      void this.sweep(room).catch((err: Error) => console.warn('chat:', err.message));
    }
    this.made.add(id);
  }

  /** Deletes the host's old rooms. Nobody else can: a room belongs to the device that made it. */
  private async sweep(current: ChatRoom) {
    const mine = ref(this.db, `chats/${current.hostUid}`);
    const old = await get(query(mine, orderByChild('at'), endAt(this.tooOld())));
    const ids: string[] = [];
    old.forEach((room) => void (room.key && room.key !== current.sessionId && ids.push(room.key)));
    await Promise.all(ids.map((id) => remove(child(mine, id))));
  }

  async send(room: ChatRoom, uid: string, name: string, text: string) {
    const base = this.at(room);
    const id = push(child(base, 'messages')).key!;
    // the writer's "last message" time goes in with it: the rules use it to slow a flood down
    await update(base, {
      [`messages/${id}`]: { uid, name, text, at: serverTimestamp() },
      [`last/${uid}`]: serverTimestamp(),
    });
  }

  async remove(room: ChatRoom, id: string) {
    await remove(child(this.at(room), `messages/${id}`));
  }

  async mute(room: ChatRoom, uid: string, muted: boolean, drop: string[]) {
    await update(this.at(room), {
      [`muted/${uid}`]: muted ? true : null,
      ...Object.fromEntries(drop.map((id) => [`messages/${id}`, null])),
    });
  }
}
