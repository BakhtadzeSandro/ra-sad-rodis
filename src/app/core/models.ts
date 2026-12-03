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

export const NAME_MAX = 24;
export const CODE_LENGTH = 6;
/** No 0/O/1/I — they are too easy to confuse when read aloud or typed. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
