import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Backend } from '../../../core/backend';
import { SessionStore } from '../../../core/session-store';
import { I18n } from '../../../i18n/i18n';
import { AnswerPanel } from '../../../ui/answer-panel/answer-panel';
import { LangSwitch } from '../../../ui/lang-switch/lang-switch';
import { MinuteRing } from '../../../ui/minute-ring/minute-ring';
import { Wordmark } from '../../../ui/wordmark/wordmark';
import { HostBar } from '../host-bar/host-bar';

/** The one screen everyone looks at during the game. The host gets the control bar on top of it. */
@Component({
  selector: 'app-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnswerPanel, HostBar, LangSwitch, MinuteRing, Wordmark],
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
  protected readonly seconds = computed(() => this.session().timer.seconds);
  protected readonly remaining = this.store.remaining;

  protected readonly showRing = computed(() => this.timerOn() && this.phase() !== 'answer');
  protected readonly running = computed(() => this.phase() === 'timer');
  protected readonly hot = computed(() => this.running() && this.remaining() <= 10);

  protected readonly caption = computed(() => {
    if (!this.running()) return this.t('timer.reading');
    if (this.remaining() === 0) return this.t('timer.over');
    if (this.hot()) return this.t('timer.last10');
    return this.t(this.seconds() === 60 ? 'timer.minute' : 'timer.running');
  });

  protected readonly segments = computed(() => {
    const n = this.current()?.n ?? 0;
    return Array.from({ length: this.session().total }, (_, i) =>
      i + 1 < n ? 'done' : i + 1 === n ? 'now' : '',
    );
  });

  /** Long questions get smaller type so they still fit on a shared screen. */
  protected readonly textSize = computed(() => {
    const length = this.current()?.question.text.length ?? 0;
    return length > 700 ? 'xs' : length > 420 ? 'sm' : '';
  });

  protected readonly handoutImage = signal<string | null>(null);
  protected readonly answerImage = signal<string | null>(null);

  constructor() {
    this.loadImage(
      () => (this.current()?.question.hasHandoutImage ? `q${this.current()!.n}` : null),
      this.handoutImage,
    );
    this.loadImage(
      () => (this.current()?.answer?.hasImage ? `a${this.current()!.n}` : null),
      this.answerImage,
    );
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
