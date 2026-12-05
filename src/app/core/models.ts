export type Phase = 'question' | 'timer' | 'answer';
export type SessionStatus = 'lobby' | 'live' | 'ended';
export type TimerSeconds = 45 | 60 | 90;

export interface TimerSettings {
  enabled: boolean;
  seconds: TimerSeconds;
}

/** What every player sees right now. Answers are copied in only on reveal. */
export interface Current {
  n: number;
  phase: Phase;
  /** Server time in ms. */
  timerStartedAt: number | null;
  question: {
    /** For a duplet / triplet: only the introduction; the parts follow in `parts`. */
    text: string;
    handoutText?: string;
    hasHandoutImage: boolean;
    /** Duplet / triplet: the parts shown so far. Later ones stay in the host's private pack. */
    parts?: string[];
    partCount?: number;
  };
  answer: null | {
    answer: string;
    accepted?: string;
    comment?: string;
    sources: string[];
    author?: string;
    hasImage: boolean;
  };
}

export interface Session {
  id: string;
  hostUid: string;
  packId: string;
  title: string;
  authors?: string;
  code: string;
  timer: TimerSettings;
  status: SessionStatus;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  total: number;
  handoutCount: number;
  playerCount?: number;
  /** Code of the follow-up session, when the host starts another game with the same pack. */
  nextCode?: string;
  /** The host's switch for the chat. Sessions from before the chat existed have none. */
  chat?: boolean;
  /**
   * The host has shut the chat for as long as a question is being played — for games where
   * teams compete and one message could give the answer to all of them. Off unless set.
   */
  chatLock?: boolean;
  /** null until the host starts the game, so nothing leaks into the lobby. */
  current: Current | null;
}

/** Seconds on the clock for what is on screen: a duplet / triplet splits the time between its parts. */
export function timerSeconds(session: Session): number {
  const parts = session.current?.question.partCount ?? 1;
  return Math.round(session.timer.seconds / Math.max(1, parts));
}

/** true while a duplet / triplet still has parts the players have not seen. */
export function hasMoreParts(current: Current | null | undefined): boolean {
  const q = current?.question;
  return !!q?.parts && !!q.partCount && q.parts.length < q.partCount;
}

export interface Player {
  uid: string;
  name: string;
  joinedAt: number;
  lastSeen: number;
}

export interface User {
  uid: string;
}

/** A session's chat lives with its host: a device that takes the game over starts a new room. */
export interface ChatRoom {
  hostUid: string;
  sessionId: string;
}

export interface ChatMessage {
  id: string;
  uid: string;
  /** The writer's name when it was sent — during the game players do not follow the whole list. */
  name: string;
  text: string;
  /** Server time in ms. */
  at: number;
}

/** What a chat room tells whoever follows it. Each part arrives on its own, as it changes. */
export interface ChatFeed {
  /** false while this device has no line to the chat. */
  connected(yes: boolean): void;
  /** Whether the room takes messages right now; null when the host has not made it yet. */
  open(open: boolean | null): void;
  /** The latest messages, oldest first. */
  messages(list: ChatMessage[]): void;
  /** People the host has silenced. */
  muted(uids: string[]): void;
}

export const CHAT_TEXT_MAX = 200;
/** One message per person in this long; the database rules refuse anything quicker. */
export const CHAT_GAP_MS = 2000;
/** How many of the latest messages a device follows. */
export const CHAT_HISTORY = 200;

export const NAME_MAX = 24;
export const CODE_LENGTH = 6;
/** No 0/O/1/I — they are too easy to confuse when read aloud or typed. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
