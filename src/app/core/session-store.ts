import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { Backend, Unsubscribe } from './backend';
import { Current, Player, Session, TimerSettings } from './models';

const HEARTBEAT_MS = 30_000;

/** Live state of one session, plus the actions the host and players can take. One per session page. */
@Injectable()
export class SessionStore {
  private readonly backend = inject(Backend);

  readonly state = signal<'loading' | 'notFound' | 'ready'>('loading');
  readonly session = signal<Session | null>(null);
  readonly players = signal<Player[]>([]);

  readonly uid = computed(() => this.backend.user()?.uid ?? null);
  readonly isHost = computed(() => !!this.uid() && this.session()?.hostUid === this.uid());
  readonly me = computed(() => this.players().find((p) => p.uid === this.uid()) ?? null);

  private unsubscribe: Unsubscribe[] = [];

  constructor() {
    // keep our player record fresh for as long as we are in the session
    const beat = setInterval(() => {
      const id = this.session()?.id;
      if (id && this.me()) void this.backend.heartbeat(id).catch(() => {});
    }, HEARTBEAT_MS);

    inject(DestroyRef).onDestroy(() => {
      clearInterval(beat);
      this.close();
    });

    effect(() => {
      // a session that disappears (deleted by the host) reads as "not found"
      if (this.state() === 'ready' && !this.session()) this.state.set('notFound');
    });
  }

  async open(code: string) {
    this.close();
    this.state.set('loading');
    this.session.set(null);
    this.players.set([]);
    try {
      if (!this.backend.user()) await this.backend.signInPlayer();
      const id = await this.backend.findSession(code);
      const first = id ? await this.backend.getSession(id) : null;
      if (!id || !first) return this.state.set('notFound');
      this.session.set(first);
      this.unsubscribe = [
        this.backend.watchSession(id, (s) => this.session.set(s)),
        this.backend.watchPlayers(id, (p) => this.players.set(p)),
      ];
      this.state.set('ready');
    } catch (err) {
      console.error(err);
      this.state.set('notFound');
    }
  }

  private close() {
    this.unsubscribe.forEach((u) => u());
    this.unsubscribe = [];
  }

  // ── Player actions ───────────────────────────────────────
  async leave() {
    const id = this.session()?.id;
    if (id) await this.backend.leave(id);
  }

  // ── Host actions ─────────────────────────────────────────
  async setTimer(timer: TimerSettings) {
    const id = this.requireId();
    await this.backend.updateSession(id, (s) => (s.status === 'lobby' ? { timer } : null));
  }

  /** lobby → live, publishing question 1. */
  async start() {
    const session = this.session();
    if (!session) throw new Error('no session');
    const current = await this.publishQuestion(session, 1);
    await this.backend.updateSession(session.id, (s) =>
      s.status === 'lobby' ? { status: 'live', startedAt: this.backend.now(), current } : null,
    );
  }

  /** Reads question n from the private pack and prepares what players may see of it. */
  private async publishQuestion(session: Session, n: number): Promise<Current> {
    const q = await this.backend.getQuestion(session.packId, n);
    if (!q) throw new Error(`question ${n} not found`);
    if (q.handoutImage) await this.backend.setMedia(session.id, `q${n}`, q.handoutImage);
    const question: Current['question'] = { text: q.text, hasHandoutImage: !!q.handoutImage };
    if (q.handoutText) question.handoutText = q.handoutText;
    return { n, phase: 'question', timerStartedAt: null, question, answer: null };
  }

  private requireId(): string {
    const id = this.session()?.id;
    if (!id) throw new Error('no session');
    return id;
  }
}
