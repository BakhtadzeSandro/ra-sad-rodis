import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Backend, Unsubscribe } from './backend';
import { Clock } from './clock';
import { rememberHostKey } from './host-key';
import { Stats } from './stats';
import {
  Current,
  Phase,
  Player,
  Session,
  TimerSettings,
  hasMoreParts,
  timerSeconds,
} from './models';

/** Where the game stands; a host action is applied only if this has not changed meanwhile. */
const step = (c: Current) => `${c.n}:${c.phase}:${c.question.parts?.length ?? 0}`;

const HEARTBEAT_MS = 30_000;
const AUTO_RETRY_MS = 3000;
/** How often to try again while this device's clock has not been measured yet. */
const CLOCK_RETRY_MS = 2500;
/** One more measurement soon after the first: the connection is warm by then, so it is sharper. */
const CLOCK_REFINE_MS = 1500;
/** Two missed heartbeats and a bit: after this long without a sign of life someone counts as away. */
const AWAY_MS = 75_000;

/** Live state of one session, plus the actions the host and players can take. One per session page. */
@Injectable()
export class SessionStore {
  private readonly backend = inject(Backend);
  private readonly clock = inject(Clock);
  private readonly stats = inject(Stats);

  readonly state = signal<'loading' | 'notFound' | 'ready'>('loading');
  readonly session = signal<Session | null>(null);
  readonly players = signal<Player[]>([]);

  readonly uid = computed(() => this.backend.user()?.uid ?? null);
  readonly isHost = computed(() => !!this.uid() && this.session()?.hostUid === this.uid());
  readonly me = computed(() => this.players().find((p) => p.uid === this.uid()) ?? null);

  /**
   * Players need the whole list only in the lobby. During the game they follow just the host and
   * themselves — otherwise every heartbeat of every player is re-read by every other player.
   */
  private readonly narrow = computed(() => {
    const session = this.session();
    return !!session && session.status !== 'lobby' && !this.isHost();
  });

  /**
   * false until this device's clock is known to agree with the server's. Device clocks are often
   * minutes off, so until then nothing here trusts the time: no countdown, no "away", no reveal.
   */
  readonly clockReady = this.backend.clockSynced;

  /** false once the host has shown no sign of life for a while. Unknown counts as present. */
  readonly hostOnline = computed(() => {
    const host = this.players().find((p) => p.uid === this.session()?.hostUid);
    return !host || this.isOnline(host);
  });

  isOnline(player: Player): boolean {
    return !this.clockReady() || this.clock.now() - player.lastSeen < AWAY_MS;
  }

  /** People who typed a name somebody already has: the second gets 2, the third 3… */
  readonly repeats = computed(() => {
    const count = new Map<string, number>();
    const nth = new Map<string, number>();
    for (const p of this.players()) {
      const key = p.name.trim().toLocaleLowerCase();
      const n = (count.get(key) ?? 0) + 1;
      count.set(key, n);
      if (n > 1) nth.set(p.uid, n);
    }
    return nth;
  });

  /** Names as shown, so that namesakes can be told apart: "ანა", "ანა (2)". */
  readonly names = computed(() => {
    const repeats = this.repeats();
    return new Map(
      this.players().map((p) => {
        const nth = repeats.get(p.uid);
        return [p.uid, nth ? `${p.name} (${nth})` : p.name];
      }),
    );
  });

  /** Length of the timer for what is on screen (a duplet / triplet part gets a share of it). */
  readonly seconds = computed(() => {
    const session = this.session();
    return session ? timerSeconds(session) : 60;
  });

  /** Whole seconds left on the running timer; the full length when it is not running. */
  readonly remaining = computed(() => {
    const session = this.session();
    const seconds = this.seconds();
    const startedAt = session?.current?.timerStartedAt;
    if (session?.current?.phase !== 'timer' || startedAt == null || !this.clockReady())
      return seconds;
    const left = Math.ceil((startedAt + seconds * 1000 - this.clock.now()) / 1000);
    return Math.max(0, Math.min(seconds, left));
  });

  /** A host action is being written. */
  readonly busy = computed(() => this.pending() > 0);
  private readonly pending = signal(0);

  /** The automatic reveal at zero did not go through (it keeps retrying). */
  readonly autoRevealFailed = signal(false);
  private autoRevealing = false;
  private readonly autoRetry = signal(0);

  /** Note for whoever reads the current question aloud. Host only: it never leaves the pack. */
  readonly readerNote = signal<string | null>(null);
  private readonly notes = new Map<number, string | null>();

  /** false until the first player list has arrived — before that "am I in?" has no answer yet. */
  readonly playersLoaded = signal(false);

  private unsubscribe: Unsubscribe[] = [];
  private opening = 0;
  private stopPlayers: Unsubscribe = () => {};

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      removeEventListener('visibilitychange', onVisible);
      this.close();
      this.stopPlayers();
    });

    // Keep our player record fresh. The host always, because the host's tab usually sits behind a
    // voice call and must not look "away". Players only in the lobby, where the host sees who is
    // still there, and only while their tab is visible: during the game nobody looks at it.
    // Driven by the clock, which keeps ticking in background tabs.
    let lastBeat = Date.now();
    const beat = () => {
      const id = this.session()?.id;
      if (!id || !this.me() || this.session()?.status === 'ended') return;
      lastBeat = Date.now();
      void this.backend.heartbeat(id).catch(() => {});
    };
    const watched = () =>
      this.isHost() ||
      (this.session()?.status === 'lobby' && document.visibilityState === 'visible');
    effect(() => {
      this.clock.now();
      if (Date.now() - lastBeat < HEARTBEAT_MS) return;
      untracked(() => {
        if (watched()) beat();
      });
    });
    const onVisible = () => {
      if (watched() && Date.now() - lastBeat > 5000) beat();
    };
    addEventListener('visibilitychange', onVisible);

    // The same write measures this device's clock against the server's. It needs our own record,
    // so it starts as soon as we are in — and keeps trying, because the countdown and the
    // automatic reveal both wait for it.
    const joined = computed(() => this.state() === 'ready' && !!this.me());
    const clockTry = signal(0);
    let refined = false;
    effect((onCleanup) => {
      clockTry();
      if (!joined() || this.session()?.status === 'ended') return;
      const ready = this.clockReady();
      if (ready && refined) return;
      const timer = setTimeout(
        () => {
          refined = ready;
          beat();
          clockTry.update((n) => n + 1);
        },
        ready ? CLOCK_REFINE_MS : untracked(clockTry) ? CLOCK_RETRY_MS : 0,
      );
      onCleanup(() => clearTimeout(timer));
    });

    // Follow the player list — all of it, or just the host and ourselves (see `narrow`).
    // Only ids are read here, so a new question does not restart the listeners.
    const sessionId = computed(() => (this.state() === 'ready' ? this.session()?.id : undefined));
    const hostUid = computed(() => this.session()?.hostUid);
    effect((onCleanup) => {
      const id = sessionId();
      const uid = this.uid();
      const host = hostUid();
      if (!id || !uid || !host) return;
      if (!this.narrow()) {
        this.stopPlayers = this.backend.watchPlayers(id, (p) => {
          this.players.set(p);
          this.playersLoaded.set(true);
        });
      } else {
        // wait for both answers before replacing the list, so nobody "leaves" for a moment
        const seen = new Map<string, Player | null>();
        const follow = (who: string) =>
          this.backend.watchPlayer(id, who, (p) => {
            seen.set(who, p);
            if (seen.size < 2) return;
            this.players.set([...seen.values()].filter((x) => !!x));
            this.playersLoaded.set(true);
          });
        const stops = [follow(host), follow(uid)];
        this.stopPlayers = () => stops.forEach((stop) => stop());
      }
      onCleanup(() => this.stopPlayers());
    });

    // The host's browser runs the game: when the time is up it shows the answer to everyone.
    effect(() => {
      const session = this.session();
      if (!this.isHost() || session?.status !== 'live' || session.current?.phase !== 'timer')
        return;
      this.autoRetry();
      // between the parts of a duplet / triplet the host reads the next one; nothing is revealed
      if (hasMoreParts(session.current)) return;
      // A clock that has not been measured may be minutes ahead: a host who reloads the page in the
      // middle of the minute must not show everyone the answer on the strength of it.
      if (!this.clockReady()) return;
      if (this.remaining() > 0 || this.busy() || this.autoRevealing) return;
      this.autoRevealing = true;
      untracked(() =>
        this.reveal().then(
          () => {
            this.autoRevealing = false;
            this.autoRevealFailed.set(false);
          },
          (err) => {
            // offline, most likely: say so and try again shortly instead of hammering
            console.error(err);
            this.autoRevealFailed.set(true);
            setTimeout(() => {
              this.autoRevealing = false;
              this.autoRetry.update((n) => n + 1);
            }, AUTO_RETRY_MS);
          },
        ),
      );
    });

    // The reader's note for the question on screen, straight from the host's private pack.
    const noteFor = computed(() => {
      const session = this.session();
      return this.isHost() && session?.status === 'live' && session.current
        ? { packId: session.packId, n: session.current.n }
        : null;
    });
    effect((onCleanup) => {
      const want = noteFor();
      this.readerNote.set(want ? (this.notes.get(want.n) ?? null) : null);
      if (!want || this.notes.has(want.n)) return;
      let stale = false;
      onCleanup(() => (stale = true));
      void this.backend
        .getQuestion(want.packId, want.n)
        .then((q) => {
          this.notes.set(want.n, q?.readerNote ?? null);
          if (!stale) this.readerNote.set(q?.readerNote ?? null);
        })
        .catch(() => {});
    });

    effect(() => {
      // a session that disappears (deleted by the host) reads as "not found"
      if (this.state() === 'ready' && !this.session()) this.state.set('notFound');
    });
  }

  /**
   * `claim` comes from a host link: the key that lets this browser take the session over, and the
   * name to appear under in the player list.
   */
  async open(code: string, claim?: { key: string; name: string }) {
    this.close();
    this.notes.clear();
    const opening = ++this.opening;
    this.state.set('loading');
    this.session.set(null);
    this.players.set([]);
    this.playersLoaded.set(false);
    try {
      if (!this.backend.user()) await this.backend.signIn();
      const id = await this.backend.findSession(code);
      const first = id ? await this.backend.getSession(id) : null;
      // the address changed while we were loading: a newer open() has taken over
      if (opening !== this.opening) return;
      if (!id || !first) return this.state.set('notFound');
      if (claim) await this.claim(first, claim.key, claim.name);
      if (opening !== this.opening) return;
      this.session.set(first);
      this.unsubscribe = [this.backend.watchSession(id, (s) => this.session.set(s))];
      this.state.set('ready');
    } catch (err) {
      console.error(err);
      if (opening === this.opening) this.state.set('notFound');
    }
  }

  /** Host recovery. A wrong or outdated key changes nothing: the visitor stays an ordinary player. */
  private async claim(session: Session, key: string, name: string) {
    try {
      if (session.hostUid !== this.uid()) {
        await this.backend.claimHost(session, key);
        session.hostUid = this.uid()!;
      }
      rememberHostKey(session.packId, key);
      // the host is in the player list too; an ended session takes no new players, which is fine
      await this.backend.join(session.id, name).catch(() => {});
    } catch (err) {
      console.error(err);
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

  /** Host only: takes a player out of the session (a double entry, a stranger). */
  async removePlayer(uid: string) {
    await this.backend.removePlayer(this.requireId(), uid);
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
    let started = false;
    await this.backend.updateSession(session.id, (s) => {
      started = s.status === 'lobby';
      return started ? { status: 'live', startedAt: this.backend.now(), current } : null;
    });
    if (started) this.stats.event('game_started', { players: this.players().length });
  }

  startTimer() {
    return this.act(['question'], async () => {
      // every screen counts down from this moment, so it has to be the server's time
      for (let waited = 0; !this.clockReady() && waited < 4000; waited += 100)
        await new Promise((resolve) => setTimeout(resolve, 100));
      if (!this.clockReady()) throw new Error('clock not measured yet');
      return { phase: 'timer', timerStartedAt: this.backend.now() };
    });
  }

  /** Stops a clock started by mistake: back to "the host is reading", ready to be started again. */
  resetTimer() {
    return this.act(['timer'], async () => ({ phase: 'question', timerStartedAt: null }));
  }

  /** Jumps straight to question n, whatever is on screen. */
  goTo(n: number) {
    return this.act(['question', 'timer', 'answer'], async (session, cur) =>
      Number.isInteger(n) && n >= 1 && n <= session.total && n !== cur.n
        ? this.publishQuestion(session, n)
        : null,
    );
  }

  /** Shows the answer to everyone — pressed by the host, or automatic when the time is up. */
  reveal() {
    return this.act(['question', 'timer'], async (session, cur) => {
      const a = await this.backend.getAnswer(session.packId, cur.n);
      if (a?.answerImage) await this.backend.setMedia(session.id, `a${cur.n}`, a.answerImage);
      const answer: NonNullable<Current['answer']> = {
        answer: a?.answer ?? '',
        sources: a?.sources ?? [],
        hasImage: !!a?.answerImage,
      };
      if (a?.accepted) answer.accepted = a.accepted;
      if (a?.comment) answer.comment = a.comment;
      if (a?.author) answer.author = a.author;
      return { phase: 'answer', answer };
    });
  }

  /** Duplet / triplet: shows the next part, with a fresh clock waiting to be started. */
  nextPart() {
    return this.act(['question', 'timer'], async (session, cur) => {
      if (!hasMoreParts(cur)) return null;
      const q = await this.backend.getQuestion(session.packId, cur.n);
      const shown = cur.question.parts!.length;
      if (!q?.blitz || q.blitz.parts.length <= shown) return null;
      return {
        phase: 'question',
        timerStartedAt: null,
        question: { ...cur.question, parts: q.blitz.parts.slice(0, shown + 1) },
      };
    });
  }

  next() {
    return this.act(['answer'], async (session, cur) =>
      cur.n < session.total ? this.publishQuestion(session, cur.n + 1) : null,
    );
  }

  back() {
    return this.act(['question', 'timer', 'answer'], async (session, cur) =>
      cur.n > 1 ? this.publishQuestion(session, cur.n - 1) : null,
    );
  }

  /** Ends the game after the last answer — or, with `early`, right now, wherever it stands. */
  async finish(early = false) {
    const session = this.session();
    if (!session) throw new Error('no session');
    let reached = 0;
    await this.track(() =>
      this.backend.updateSession(session.id, (s) => {
        reached = 0;
        if (s.status !== 'live') return null;
        if (!early && !(s.current?.phase === 'answer' && s.current.n >= s.total)) return null;
        reached = s.current?.n ?? 1;
        // a device that took the game over a moment ago may not have the list of players yet:
        // better no count than "0 players" on everyone's closing screen
        const playerCount = this.players().length;
        return {
          status: 'ended',
          endedAt: this.backend.now(),
          ...(playerCount ? { playerCount } : {}),
        };
      }),
    );
    if (reached)
      this.stats.event(early ? 'game_stopped' : 'game_finished', {
        players: this.players().length,
        questions: reached,
      });
    void this.backend.clearMedia(session.id).catch(() => {});
  }

  /** A fresh session with the same pack and settings. Returns its code; players get a link to it. */
  async restart(hostName: string): Promise<string> {
    const old = this.session();
    if (!old || old.status !== 'ended') throw new Error('not ended');
    let code = '';
    await this.track(async () => {
      const fresh = await this.backend.createSession({
        packId: old.packId,
        title: old.title,
        ...(old.authors ? { authors: old.authors } : {}),
        total: old.total,
        handoutCount: old.handoutCount,
      });
      await this.backend.updateSession(fresh.id, () => ({
        timer: old.timer,
        ...(old.chat === undefined ? {} : { chat: old.chat }),
        ...(old.chatLock ? { chatLock: true } : {}),
      }));
      await this.backend.join(fresh.id, this.me()?.name ?? hostName);
      await this.backend.updateSession(old.id, () => ({ nextCode: fresh.code }));
      code = fresh.code;
    });
    return code;
  }

  /**
   * One host step. `build` prepares the change from what the host sees now; it is written only
   * if the game is still on that same question and phase, so a double click can't skip a question.
   */
  private async act(
    phases: Phase[],
    build: (session: Session, cur: Current) => Promise<Partial<Current> | null>,
  ) {
    const session = this.session();
    const cur = session?.current;
    if (!session || !cur || session.status !== 'live' || !phases.includes(cur.phase)) return;
    await this.track(async () => {
      const change = await build(session, cur);
      if (!change) return;
      await this.backend.updateSession(session.id, (s) =>
        s.status === 'live' && s.current && step(s.current) === step(cur)
          ? { current: { ...s.current, ...change } }
          : null,
      );
      // The write is confirmed a moment before the new state reaches this screen. Stay busy until
      // it does, so the buttons never show the previous step as clickable.
      const moved = () => {
        const now = this.session()?.current;
        return !now || step(now) !== step(cur);
      };
      for (let waited = 0; !moved() && waited < 2000; waited += 40)
        await new Promise((resolve) => setTimeout(resolve, 40));
    });
  }

  private async track(work: () => Promise<void>) {
    this.pending.update((n) => n + 1);
    try {
      await work();
    } finally {
      this.pending.update((n) => n - 1);
    }
  }

  /** Reads question n from the private pack and prepares what players may see of it. */
  private async publishQuestion(session: Session, n: number): Promise<Current> {
    const q = await this.backend.getQuestion(session.packId, n);
    if (!q) throw new Error(`question ${n} not found`);
    this.notes.set(n, q.readerNote ?? null);
    if (q.handoutImage) await this.backend.setMedia(session.id, `q${n}`, q.handoutImage);
    const question: Current['question'] = { text: q.text, hasHandoutImage: !!q.handoutImage };
    if (q.blitz) {
      // one part at a time: the rest are published as the host gets to them
      question.text = q.blitz.intro;
      question.parts = q.blitz.parts.slice(0, 1);
      question.partCount = q.blitz.parts.length;
    }
    if (q.handoutText) question.handoutText = q.handoutText;
    return { n, phase: 'question', timerStartedAt: null, question, answer: null };
  }

  private requireId(): string {
    const id = this.session()?.id;
    if (!id) throw new Error('no session');
    return id;
  }
}
