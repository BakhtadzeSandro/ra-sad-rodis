import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Backend } from '../../../core/backend';
import { hasMoreParts } from '../../../core/models';
import { SessionStore } from '../../../core/session-store';
import { Sound } from '../../../core/sound';
import { I18n } from '../../../i18n/i18n';
import { Icon } from '../../../ui/icon/icon';
import { AnswerPanel } from '../../../ui/answer-panel/answer-panel';
import { DemoBadge } from '../../../ui/demo-badge/demo-badge';
import { Dock } from '../../../ui/dock/dock';
import { LangSwitch } from '../../../ui/lang-switch/lang-switch';
import { MinuteRing } from '../../../ui/minute-ring/minute-ring';
import { Wordmark } from '../../../ui/wordmark/wordmark';
import { HostBar } from '../host-bar/host-bar';

/** The one screen everyone looks at during the game. The host gets the control bar on top of it. */
@Component({
  selector: 'app-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnswerPanel, DemoBadge, Dock, HostBar, Icon, LangSwitch, MinuteRing, Wordmark],
  styleUrl: './game.css',
  templateUrl: './game.html',
})
export class Game {
  private readonly backend = inject(Backend);
  protected readonly store = inject(SessionStore);
  protected readonly t = inject(I18n).t;

  protected readonly session = computed(() => this.store.session()!);
  protected readonly current = computed(() => this.session().current);
  protected readonly phase = computed(() => this.current()?.phase ?? 'question');
  protected readonly timerOn = computed(() => this.session().timer.enabled);
  protected readonly seconds = this.store.seconds;
  /** Duplet / triplet with parts still to come: the time running out reveals nothing yet. */
  protected readonly moreParts = computed(() => hasMoreParts(this.current()));
  protected readonly remaining = this.store.remaining;

  protected readonly showRing = computed(() => this.timerOn() && this.phase() !== 'answer');
  /** The clock is on, but this device has not yet learnt the exact time (a moment after loading). */
  protected readonly syncing = computed(() => this.phase() === 'timer' && !this.store.clockReady());
  protected readonly running = computed(() => this.phase() === 'timer' && !this.syncing());
  protected readonly hot = computed(() => this.running() && this.remaining() <= 10);

  protected readonly caption = computed(() => {
    if (this.syncing()) return this.t('session.loading');
    if (!this.running()) return this.t('timer.reading');
    if (this.remaining() === 0) return this.t('timer.over');
    if (this.hot()) return this.t('timer.last10');
    return this.t(
      this.session().timer.seconds === 60 && !this.current()?.question.partCount
        ? 'timer.minute'
        : 'timer.running',
    );
  });

  protected readonly segments = computed(() => {
    const n = this.current()?.n ?? 0;
    return Array.from({ length: this.session().total }, (_, i) =>
      i + 1 < n ? 'done' : i + 1 === n ? 'now' : '',
    );
  });

  /** Long questions get smaller type so they still fit on a shared screen. */
  protected readonly textSize = computed(() => {
    const q = this.current()?.question;
    const length = (q?.text.length ?? 0) + (q?.parts ?? []).reduce((sum, p) => sum + p.length, 0);
    return length > 700 ? 'xs' : length > 420 ? 'sm' : '';
  });

  private readonly sound = inject(Sound);
  /**
   * Off for players unless they turn it on: in one room, a dozen phones beeping at once helps
   * nobody. The host's device is the one that gives the signal.
   */
  protected readonly soundOn = computed(() => this.sound.choice() ?? this.store.isHost());

  protected readonly handoutImage = signal<string | null>(null);
  protected readonly answerImage = signal<string | null>(null);

  constructor() {
    // browsers (iPhones above all) play nothing until the page has been touched once
    const unlock = () => this.soundOn() && this.sound.unlock();
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);
    inject(DestroyRef).onDestroy(() => {
      removeEventListener('pointerdown', unlock);
      removeEventListener('keydown', unlock);
    });
    this.cueTimer();
    this.keepAwake();
    this.loadImage(
      () => (this.current()?.question.hasHandoutImage ? `q${this.current()!.n}` : null),
      this.handoutImage,
    );
    this.loadImage(
      () => (this.current()?.answer?.hasImage ? `a${this.current()!.n}` : null),
      this.answerImage,
    );
  }

  protected toggleSound() {
    this.sound.set(!this.soundOn());
  }

  /** A beep at ten seconds left and a longer one at zero — only when the clock really gets there. */
  private cueTimer() {
    let before: number | null = null;
    effect(() => {
      const left = this.running() ? this.remaining() : null;
      const was = before;
      before = left;
      if (left === null || was === null || left >= was || !untracked(this.soundOn)) return;
      if (left === 0) this.sound.play('end');
      else if (left === 10) this.sound.play('warn');
    });
  }

  /** Phones dim and lock after half a minute without a touch — not while a question is on. */
  private keepAwake() {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const request = async () => {
      if (gone || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        lock = (await navigator.wakeLock?.request('screen')) ?? null;
        if (gone) void lock?.release();
      } catch {
        /* battery saver or an old browser: nothing to do */
      }
    };
    // the lock is dropped whenever the tab is hidden, so take it again on return
    addEventListener('visibilitychange', request);
    void request();
    inject(DestroyRef).onDestroy(() => {
      gone = true;
      removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => {});
    });
  }

  /** Fetches the image for `key()` whenever it changes; a slow reply for an old question is dropped. */
  private loadImage(key: () => string | null, into: ReturnType<typeof signal<string | null>>) {
    const wanted = computed(key);
    effect((onCleanup) => {
      const k = wanted();
      into.set(null);
      if (!k) return;
      let stale = false;
      onCleanup(() => (stale = true));
      const sessionId = this.session().id;
      const attempt = (tries: number) =>
        void this.backend
          .getMedia(sessionId, k)
          .catch(() => null)
          .then((image) => {
            if (stale) return;
            if (image) into.set(image);
            else if (tries > 0) setTimeout(() => attempt(tries - 1), 1500);
          });
      attempt(5);
    });
  }
}
