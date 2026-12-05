import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { I18n } from '../i18n/i18n';
import { Backend } from './backend';
import { CHAT_GAP_MS, CHAT_TEXT_MAX, ChatMessage, ChatRoom, NAME_MAX } from './models';
import { SessionStore } from './session-store';
import { reloadIfStale } from './stale';

/** Why nobody can write right now. */
export type ChatBlock = 'playing' | 'muted' | 'offline' | 'closed';

/** A message as the panel shows it. */
export interface ChatLine extends ChatMessage {
  mine: boolean;
  /** Written by the session's host. */
  host: boolean;
  /** First of a run by one person: it carries the name and the time. */
  lead: boolean;
}

/** Where the docked panel begins: wide enough to keep the game's two columns next to it. */
export const CHAT_DOCK_QUERY = '(min-width: 1280px)';

const SEEN_KEY = 'rsr:chat-seen:';
/** Messages by one person further apart than this get the name and time again. */
const RUN_MS = 3 * 60_000;
const SEND_WAIT_MS = 10_000;
/** The rules count from when the server took the message; we hear of it a moment later. */
const GAP_MARGIN_MS = 300;
const RETRY_MS = 3000;
/** After the room was opened or shut: look once more, in case the game moved on meanwhile. */
const RECHECK_MS = 1000;
/**
 * The line to the chat takes a moment to come up, and the host's device opens the room a moment
 * after the answer appears. Only a longer wait is worth telling anyone about.
 */
const TROUBLE_AFTER_MS = 2500;

/** Control characters and the ones that reorder text have no place in a one-line message. */
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

/** What is typed, as it is sent and shown: one line, no stray spaces, never over the limit. */
export function tidy(text: string, max = CHAT_TEXT_MAX): string {
  return text.replace(UNSEEN, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function seenBefore(sessionId: string): number {
  try {
    return Number(sessionStorage.getItem(SEEN_KEY + sessionId)) || 0;
  } catch {
    return 0;
  }
}

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/**
 * A session's chat: the room's live state and what its people can do in it. One per session
 * page. The chat is the host's to switch on and off — and, where teams compete, to shut for as
 * long as a question is being played — and exists only for people who are in the session.
 */
@Injectable()
export class ChatStore {
  private readonly backend = inject(Backend);
  private readonly store = inject(SessionStore);
  private readonly t = inject(I18n).t;

  private readonly room = computed<ChatRoom | null>(
    () => {
      const session = this.store.session();
      if (this.store.state() !== 'ready' || !session?.chat) return null;
      if (!this.store.isHost() && !this.store.me()) return null;
      return { hostUid: session.hostUid, sessionId: session.id };
    },
    { equal: (a, b) => a?.hostUid === b?.hostUid && a?.sessionId === b?.sessionId },
  );
  /** The session has a chat and this visitor is in the session. */
  readonly available = computed(() => !!this.room());

  // ── What the room says ───────────────────────────────────
  readonly connected = signal(false);
  /** null: the host has not made the room yet. Meaningless until `roomKnown`. */
  private readonly roomOpen = signal<boolean | null>(null);
  private readonly roomKnown = signal(false);
  private readonly received = signal<ChatMessage[]>([]);
  private readonly mutedUids = signal<string[]>([]);

  /** The swear-word filter, which comes with its word lists in a file of its own. */
  private readonly mask = signal<((text: string) => string) | null>(null);
  /** Filtering is the slow part, and messages do not change: each is done once. */
  private readonly cleaned = new Map<string, string>();
  /** Names seen in messages — the host's device knows everyone, a player's only whoever wrote. */
  private readonly names = new Map<string, string>();

  /** A question is being played: its answer is not on screen yet. */
  readonly playing = computed(() => {
    const session = this.store.session();
    return session?.status === 'live' && session.current?.phase !== 'answer';
  });
  /** The host keeps the chat shut during questions, and one is being played: nobody writes. */
  readonly locked = computed(() => !!this.store.session()?.chatLock && this.playing());

  readonly lines = computed<ChatLine[]>(() => {
    if (!this.mask()) return [];
    const muted = new Set(this.mutedUids());
    const known = this.store.names();
    const me = this.store.uid();
    const host = this.store.session()?.hostUid;
    const out: ChatLine[] = [];
    let before: ChatMessage | undefined;
    for (const m of this.received()) {
      if (muted.has(m.uid)) continue;
      out.push({
        ...m,
        name: this.clean(known.get(m.uid) ?? m.name, NAME_MAX + 6),
        text: this.clean(m.text),
        mine: m.uid === me,
        host: m.uid === host,
        lead: !before || before.uid !== m.uid || m.at - before.at > RUN_MS,
      });
      before = m;
    }
    return out;
  });

  /** People the host has silenced, for the host's list. */
  readonly muted = computed(() => {
    const known = this.store.names();
    return this.mutedUids().map((uid) => ({
      uid,
      name: this.clean(known.get(uid) ?? this.names.get(uid) ?? '?', NAME_MAX + 6),
    }));
  });

  private readonly offlineLong = this.lasting(() => this.available() && !this.connected());
  private readonly closedLong = this.lasting(
    () => this.available() && !this.locked() && this.roomOpen() !== true,
  );
  readonly block = computed<ChatBlock | null>(() => {
    if (this.locked()) return 'playing';
    if (this.mutedUids().includes(this.store.uid() ?? '')) return 'muted';
    if (this.offlineLong()) return 'offline';
    return this.closedLong() ? 'closed' : null;
  });

  // ── This visitor's side ──────────────────────────────────
  /** The panel is on screen. */
  readonly open = signal(false);
  /** Wide screens show the panel beside the game; the others show it over the whole screen. */
  readonly wide = signal(matchMedia(CHAT_DOCK_QUERY).matches);
  readonly draft = signal('');
  readonly sending = signal(false);
  readonly error = signal<'send' | 'action' | null>(null);
  private readonly cooling = signal(false);
  readonly canSend = computed(
    () =>
      !this.block() &&
      this.connected() &&
      this.roomOpen() === true &&
      !this.sending() &&
      !this.cooling(),
  );

  /** Time of the newest message this visitor has looked at. */
  private readonly seenAt = signal(0);
  readonly unread = computed(() => {
    if (this.open()) return 0;
    const seen = this.seenAt();
    return this.lines().filter((m) => !m.mine && m.at > seen).length;
  });

  /** A switch of the chat by the host is being written. */
  readonly switching = signal(false);
  private readonly retry = signal(0);
  private syncing = false;

  constructor() {
    const media = matchMedia(CHAT_DOCK_QUERY);
    const resized = () => this.wide.set(media.matches);
    media.addEventListener('change', resized);
    inject(DestroyRef).onDestroy(() => media.removeEventListener('change', resized));

    // The filter is fetched when the first chat appears, and nothing is shown before it is there.
    effect(() => {
      if (!this.available() || untracked(this.mask)) return;
      import('./chat-filter').then(
        (m) => this.mask.set(m.mask),
        (err) => reloadIfStale(err) || console.warn(err),
      );
    });

    // Follow the room. A device that takes the game over starts a new one, and everyone moves there.
    effect((onCleanup) => {
      const room = this.room();
      this.connected.set(false);
      this.roomKnown.set(false);
      this.roomOpen.set(null);
      this.received.set([]);
      this.mutedUids.set([]);
      this.cleaned.clear();
      if (!room) return this.open.set(false);
      this.seenAt.set(seenBefore(room.sessionId));
      onCleanup(
        this.backend.watchChat(room, {
          connected: (yes) => this.connected.set(yes),
          open: (open) => {
            this.roomOpen.set(open);
            this.roomKnown.set(true);
          },
          messages: (list) => {
            for (const m of list) this.names.set(m.uid, m.name);
            this.received.set(list);
          },
          muted: (uids) => this.mutedUids.set(uids),
        }),
      );
    });

    // The host's device keeps the room in step with the game: shut while a question is played, if
    // the host wants that. The database refuses messages to a shut room, whatever a browser sends.
    effect(() => {
      const room = this.room();
      this.retry();
      if (!room || !this.store.isHost() || !this.connected() || !this.roomKnown()) return;
      const want = !this.locked();
      if (this.roomOpen() === want || this.syncing) return;
      this.syncing = true;
      const again = (ms: number) =>
        setTimeout(() => {
          this.syncing = false;
          this.retry.update((n) => n + 1);
        }, ms);
      this.backend.openChat(room, want).then(
        () => again(RECHECK_MS),
        (err) => {
          console.warn('chat:', err);
          again(RETRY_MS);
        },
      );
    });

    // What is on screen while the panel is open has been seen — also after a reload.
    effect(() => {
      if (!this.open()) return;
      const newest = this.lines().at(-1)?.at ?? 0;
      const room = untracked(this.room);
      if (!room || newest <= untracked(this.seenAt)) return;
      this.seenAt.set(newest);
      try {
        sessionStorage.setItem(SEEN_KEY + room.sessionId, String(newest));
      } catch {
        /* storage unavailable: the count starts again after a reload */
      }
    });
  }

  /** true once `condition` has held for a while without a break. */
  private lasting(condition: () => boolean) {
    const held = signal(false);
    effect((onCleanup) => {
      if (!condition()) return held.set(false);
      const timer = setTimeout(() => held.set(true), TROUBLE_AFTER_MS);
      onCleanup(() => clearTimeout(timer));
    });
    return held.asReadonly();
  }

  private clean(text: string, max?: number): string {
    const key = `${max ?? ''}:${text}`;
    let out = this.cleaned.get(key);
    if (out === undefined) {
      out = this.mask()!(tidy(text, max));
      this.cleaned.set(key, out);
    }
    return out;
  }

  /** Sends what is typed. The box empties at once; a message that did not go through comes back. */
  async send() {
    const room = this.room();
    const mask = this.mask();
    const text = tidy(this.draft());
    if (!room || !mask || !text || !this.canSend()) return;
    const name = tidy(this.store.me()?.name ?? '', NAME_MAX) || this.t('host.name');
    this.sending.set(true);
    this.error.set(null);
    this.draft.set('');
    try {
      await within(SEND_WAIT_MS, this.backend.sendChat(room, name, mask(text)));
      this.cooling.set(true);
      setTimeout(() => this.cooling.set(false), CHAT_GAP_MS + GAP_MARGIN_MS);
    } catch (err) {
      console.warn('chat:', err);
      this.error.set('send');
      const typed = this.draft();
      this.draft.set(tidy(typed ? `${text} ${typed}` : text));
    } finally {
      this.sending.set(false);
    }
  }

  // ── Host actions ─────────────────────────────────────────
  remove(id: string) {
    return this.act((room) => this.backend.deleteChatMessage(room, id));
  }

  /** Stops someone writing and removes what they wrote — or lets them write again. */
  mute(uid: string, muted: boolean) {
    const drop = muted
      ? this.received()
          .filter((m) => m.uid === uid)
          .map((m) => m.id)
      : [];
    return this.act((room) => this.backend.muteInChat(room, uid, muted, drop));
  }

  private async act(work: (room: ChatRoom) => Promise<void>) {
    const room = this.room();
    if (!room || !this.store.isHost()) return;
    this.error.set(null);
    try {
      await within(SEND_WAIT_MS, work(room));
    } catch (err) {
      console.warn('chat:', err);
      this.error.set('action');
    }
  }

  /**
   * The host's switch. Off shuts the room first, so that nothing more gets in once the chat has
   * gone from every screen.
   */
  async setEnabled(on: boolean) {
    const session = this.store.session();
    if (!session || !this.store.isHost() || this.switching()) return;
    this.switching.set(true);
    try {
      const room = this.room();
      if (!on && room)
        await within(RETRY_MS, this.backend.openChat(room, false)).catch((err) =>
          console.warn('chat:', err),
        );
      await this.backend.updateSession(session.id, (s) => (!!s.chat === on ? null : { chat: on }));
    } finally {
      this.switching.set(false);
    }
  }

  /** The host's second switch: shut the chat while a question is being played, or leave it open. */
  async setLock(on: boolean) {
    const session = this.store.session();
    if (!session || !this.store.isHost() || this.switching()) return;
    this.switching.set(true);
    try {
      await this.backend.updateSession(session.id, (s) =>
        !!s.chatLock === on ? null : { chatLock: on },
      );
    } finally {
      this.switching.set(false);
    }
  }
}
