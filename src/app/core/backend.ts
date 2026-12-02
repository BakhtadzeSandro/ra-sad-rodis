import { Signal } from '@angular/core';
import { Player, Session, User } from './models';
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
 * LocalBackend keeps it in this browser (demo mode); the Firebase one arrives with the real project.
 */
export abstract class Backend {
  /** true when data never leaves this browser. */
  abstract readonly isLocal: boolean;
  /** undefined while the sign-in state is still loading. */
  abstract readonly user: Signal<User | null | undefined>;

  /** Gives this browser an identity if it has none. No accounts: the browser remembers who it is. */
  abstract signIn(): Promise<void>;

  /** Server-aligned clock, in ms. */
  abstract now(): number;

  // Packs — readable only by their owner
  abstract savePack(pack: ParsedPack, title: string): Promise<string>;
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

  // Images shown during the game ("q3" handout, "a3" answer image)
  abstract setMedia(sessionId: string, key: string, image: string): Promise<void>;
  abstract getMedia(sessionId: string, key: string): Promise<string | null>;
  abstract clearMedia(sessionId: string): Promise<void>;

  // Players
  abstract join(sessionId: string, name: string): Promise<void>;
  abstract heartbeat(sessionId: string): Promise<void>;
  abstract leave(sessionId: string): Promise<void>;
  abstract watchPlayers(sessionId: string, cb: (players: Player[]) => void): Unsubscribe;
  /** One player's record — far cheaper than the whole list when that is all a screen needs. */
  abstract watchPlayer(sessionId: string, uid: string, cb: (p: Player | null) => void): Unsubscribe;
}
