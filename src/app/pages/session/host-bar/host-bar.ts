import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ChatStore } from '../../../core/chat-store';
import { hasMoreParts } from '../../../core/models';
import { SessionStore } from '../../../core/session-store';
import { I18n } from '../../../i18n/i18n';
import { Icon } from '../../../ui/icon/icon';

type Action = 'back' | 'startTimer' | 'reveal' | 'nextPart' | 'next' | 'finish' | 'resetTimer';

/** Two key presses closer together than this are one press and a slip. */
const KEY_GAP_MS = 700;

/** Host-only controls under the game screen: start the timer, show the answer, move on. */
@Component({
  selector: 'app-host-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink],
  styleUrl: './host-bar.css',
  templateUrl: './host-bar.html',
  host: {
    role: 'region',
    '[attr.aria-label]': 't("hostbar.label")',
    '(window:keydown)': 'onKey($event)',
    '(document:click)': 'onOutside($event)',
  },
})
export class HostBar {
  private readonly router = inject(Router);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly store = inject(SessionStore);
  protected readonly chat = inject(ChatStore);
  protected readonly t = inject(I18n).t;

  /** Seconds left on the timer, for the hint. */
  readonly remaining = input(0);

  protected readonly failed = signal(false);
  /** The "more actions" menu: stop the timer, jump to a question, end the game. */
  protected readonly menu = signal(false);
  protected readonly confirmEnd = signal(false);

  private readonly session = computed(() => this.store.session()!);
  private readonly current = computed(() => this.session().current!);
  protected readonly total = computed(() => this.session().total);
  protected readonly ended = computed(() => this.session().status === 'ended');
  protected readonly phase = computed(() => this.current().phase);
  protected readonly timerOn = computed(() => this.session().timer.enabled);
  protected readonly chatOn = computed(() => !!this.session().chat);
  protected readonly chatLock = computed(() => !!this.session().chatLock);
  /** Duplet / triplet with parts the players have not seen yet. */
  protected readonly moreParts = computed(() => hasMoreParts(this.current()));
  private readonly blitz = computed(() => !!this.current().question.partCount);
  protected readonly startLabel = computed(() => {
    if (this.blitz()) return this.t('hostbar.startSec', { n: this.store.seconds() });
    return this.t(this.session().timer.seconds === 60 ? 'hostbar.startMinute' : 'hostbar.start');
  });
  protected readonly first = computed(() => this.current().n <= 1);
  protected readonly last = computed(() => this.current().n >= this.session().total);

  /**
   * What Space, Enter and → do: the step forward. Never "show the answer now" while the clock
   * runs, and never the end of the game — a slip of the finger must not cost anyone a question.
   */
  private readonly forward = computed<Action | null>(() => {
    if (this.ended()) return null;
    switch (this.phase()) {
      case 'question':
        if (this.timerOn()) return 'startTimer';
        return this.moreParts() ? 'nextPart' : 'reveal';
      case 'timer':
        return this.moreParts() && this.remaining() === 0 ? 'nextPart' : null;
      case 'answer':
        return this.last() ? null : 'next';
    }
  });
  private lastKey = 0;

  protected readonly hint = computed(() => {
    if (this.failed() || this.store.autoRevealFailed()) return this.t('hostbar.err');
    if (this.ended()) return this.t('hostbar.hint.ended');
    switch (this.phase()) {
      case 'question':
        if (this.moreParts() && !this.timerOn()) return this.t('hostbar.hint.partNoTimer');
        if (this.blitz() && this.timerOn()) return this.t('hostbar.hint.partRead');
        return this.t(this.timerOn() ? 'hostbar.hint.read' : 'hostbar.hint.noTimer');
      case 'timer':
        if (this.moreParts())
          return this.remaining() > 0
            ? this.t('hostbar.hint.partTimer', { n: this.remaining() })
            : this.t('hostbar.hint.partOver');
        return this.t('hostbar.hint.timer', { n: this.remaining() });
      case 'answer':
        return this.t(this.last() ? 'hostbar.hint.last' : 'hostbar.hint.answer');
    }
  });

  protected onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') return this.closeMenu();
    if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'ArrowRight') return;
    // a focused button, link or field keeps its own keys — and so does the whole chat panel
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('button, a, input, textarea, select, [contenteditable], app-chat')) return;
    const action = this.forward();
    if (!action || this.menu() || this.store.busy()) return;
    e.preventDefault();
    if (Date.now() - this.lastKey < KEY_GAP_MS) return;
    this.lastKey = Date.now();
    void this.run(action);
  }

  protected onOutside(e: Event) {
    if (!this.menu() || !(e.target instanceof Node)) return;
    if (!this.el.nativeElement.querySelector('.more')?.contains(e.target)) this.closeMenu();
  }

  protected toggleMenu() {
    this.confirmEnd.set(false);
    this.menu.update((open) => !open);
  }

  private closeMenu() {
    this.menu.set(false);
    this.confirmEnd.set(false);
  }

  protected toggleChat() {
    this.closeMenu();
    void this.attempt(() => this.chat.setEnabled(!this.chatOn()));
  }

  protected toggleChatLock() {
    this.closeMenu();
    void this.attempt(() => this.chat.setLock(!this.chatLock()));
  }

  protected jump(event: Event, value: string) {
    event.preventDefault();
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > this.total()) return;
    this.closeMenu();
    void this.attempt(() => this.store.goTo(n));
  }

  protected endNow() {
    this.closeMenu();
    void this.attempt(() => this.store.finish(true));
  }

  protected newSession() {
    return this.attempt(async () => {
      const code = await this.store.restart(this.t('host.name'));
      await this.router.navigate(['/s', code]);
    });
  }

  protected run(action: Action) {
    this.closeMenu();
    return this.attempt(() => this.store[action]());
  }

  private async attempt(work: () => Promise<unknown>) {
    this.failed.set(false);
    try {
      await work();
    } catch (err) {
      console.error(err);
      this.failed.set(true);
    }
  }
}
