import { Signal } from '@angular/core';
import { ChatFeed, ChatRoom, Player, Session, User } from './models';
import { ParsedAnswer, ParsedPack, ParsedQuestion } from './parse-pack';

export type Unsubscribe = () => void;

export interface NewSession {
  packId: string;
  title: string;
  authors?: string;
  total: number;
  handoutCount: number;
}

/**
 * Everything the app stores, behind one interface.
 * FirebaseBackend is the real one; LocalBackend keeps everything in this browser (demo mode).
 */
export abstract class Backend {
  /** true when data never leaves this browser. */
  abstract readonly isLocal: boolean;
  /** undefined while the sign-in state is still loading. */
  abstract readonly user: Signal<User | null | undefined>;

  /** Gives this browser an identity if it has none. No accounts: the browser remembers who it is. */
  abstract signIn(): Promise<void>;

  /** Server-aligned clock, in ms. Only this device's own clock until `clockSynced` is true. */
  abstract now(): number;
  /**
   * false until this device's clock has been measured against the server's. Phones and PCs are
   * often minutes off, so nothing that depends on the exact time may happen before.
   */
  abstract readonly clockSynced: Signal<boolean>;
  /** How far the server's clock is ahead of this device's, in ms; 0 until measured. */
  abstract readonly clockOffset: Signal<number>;

  // Packs — readable only by their owner
  /** `hostKey` is the pack's secret for host recovery (see host-key.ts). */
  abstract savePack(pack: ParsedPack, title: string, hostKey: string): Promise<string>;
  abstract getQuestion(packId: string, n: number): Promise<ParsedQuestion | null>;
  abstract getAnswer(packId: string, n: number): Promise<ParsedAnswer | null>;

  // Sessions — readable by everyone signed in, written only by the host
  abstract createSession(input: NewSession): Promise<Session>;
  abstract findSession(code: string): Promise<string | null>;
  abstract getSession(id: string): Promise<Session | null>;
  abstract watchSession(id: string, cb: (s: Session | null) => void): Unsubscribe;
  /**
   * Atomic read-modify-write. `patch` gets the current session and returns the fields to change,
   * or null to do nothing (the state has already moved on).
   */
  abstract updateSession(id: string, patch: (s: Session) => Partial<Session> | null): Promise<void>;

  /** Host recovery: with the pack's host key, this browser becomes the session's host. */
  abstract claimHost(session: Session, hostKey: string): Promise<void>;
  /** Deletes this browser's own old packs and sessions. Nothing else ever removes them. */
  abstract cleanUp(): Promise<void>;

  // Images shown during the game ("q3" handout, "a3" answer image)
  abstract setMedia(sessionId: string, key: string, image: string): Promise<void>;
  abstract getMedia(sessionId: string, key: string): Promise<string | null>;
  abstract clearMedia(sessionId: string): Promise<void>;

  // Players
  abstract join(sessionId: string, name: string): Promise<void>;
  abstract heartbeat(sessionId: string): Promise<void>;
  abstract leave(sessionId: string): Promise<void>;
  /** Host only: takes someone out of the session. They can come back with the code. */
  abstract removePlayer(sessionId: string, uid: string): Promise<void>;
  abstract watchPlayers(sessionId: string, cb: (players: Player[]) => void): Unsubscribe;
  /** One player's record — far cheaper than the whole list when that is all a screen needs. */
  abstract watchPlayer(sessionId: string, uid: string, cb: (p: Player | null) => void): Unsubscribe;

  // Chat — one room per session, kept by its host; text only, and nobody but the host removes it
  abstract watchChat(room: ChatRoom, feed: ChatFeed): Unsubscribe;
  /** Host only: makes the room if there is none yet, and lets messages in or keeps them out. */
  abstract openChat(room: ChatRoom, open: boolean): Promise<void>;
  /** Refused while the room is closed, for someone silenced, and for a second message too soon. */
  abstract sendChat(room: ChatRoom, name: string, text: string): Promise<void>;
  /** Host only. */
  abstract deleteChatMessage(room: ChatRoom, id: string): Promise<void>;
  /** Host only: stops someone writing and removes `drop`, their messages — or lets them write again. */
  abstract muteInChat(room: ChatRoom, uid: string, muted: boolean, drop?: string[]): Promise<void>;
}
