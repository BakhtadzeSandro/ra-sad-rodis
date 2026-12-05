import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ChatLine, ChatStore } from '../../../core/chat-store';
import { CHAT_TEXT_MAX } from '../../../core/models';
import { SessionStore } from '../../../core/session-store';
import { I18n } from '../../../i18n/i18n';
import { Icon } from '../../../ui/icon/icon';

/** Closer to the end than this, the list follows new messages by itself. */
const NEAR_END_PX = 80;
/** The count of characters appears when the limit is this near. */
const COUNT_FROM = CHAT_TEXT_MAX - 40;

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

/**
 * The session's chat: a button with the count of unread messages, and the panel it opens —
 * beside the game on a wide screen, over the whole screen on a narrow one.
 */
@Component({
  selector: 'app-chat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  styleUrl: './chat.css',
  templateUrl: './chat.html',
})
export class Chat {
  protected readonly chat = inject(ChatStore);
  protected readonly store = inject(SessionStore);
  protected readonly t = inject(I18n).t;

  protected readonly max = CHAT_TEXT_MAX;
  protected readonly counting = computed(() => this.chat.draft().length >= COUNT_FROM);
  /** The message whose host actions are showing. */
  protected readonly menuFor = signal<string | null>(null);
  /** New messages arrived below while the reader was further up. */
  protected readonly below = signal(false);

  /**
   * What the game is doing behind a full-screen chat: which question, the seconds left while the
   * clock runs, or that the answer is out. null where the game is in sight anyway.
   */
  protected readonly behind = computed(() => {
    const session = this.store.session();
    const current = session?.current;
    if (this.chat.wide() || session?.status !== 'live' || !current) return null;
    const running = current.phase === 'timer' && this.store.clockReady();
    return {
      n: current.n,
      answer: current.phase === 'answer',
      left: running ? this.store.remaining() : null,
    };
  });

  protected readonly label = computed(() => {
    const n = this.chat.unread();
    return n ? `${this.t('chat.title')}, ${this.t('chat.unread', { n })}` : this.t('chat.open');
  });

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  private readonly launcher = viewChild<ElementRef<HTMLElement>>('launcher');

  /** The list is at its end, so it stays there as messages come in. */
  private atEnd = true;
  private newest: string | undefined;
  private backToLauncher = false;

  constructor() {
    // A full-screen chat that nobody can write in only hides the game: it steps aside the moment
    // a question appears. (An open one stays — it is where the question is being discussed.)
    let wasLocked = untracked(this.chat.locked);
    effect(() => {
      const locked = this.chat.locked();
      if (locked && !wasLocked && !untracked(this.chat.wide)) this.chat.open.set(false);
      wasLocked = locked;
    });

    // Opening: the keyboard goes to the panel — to the text box where there is a real keyboard,
    // so that a phone does not throw its own over the messages before they have been read.
    effect(() => {
      const panel = this.panel()?.nativeElement;
      if (!panel) return;
      untracked(() => {
        this.atEnd = true;
        this.below.set(false);
        this.menuFor.set(null);
        const box = matchMedia('(hover: hover) and (pointer: fine)').matches
          ? this.box()?.nativeElement
          : null;
        (box ?? panel).focus({ preventScroll: true });
      });
    });
    effect(() => {
      const launcher = this.launcher()?.nativeElement;
      if (!launcher || !this.backToLauncher) return;
      this.backToLauncher = false;
      launcher.focus({ preventScroll: true });
    });

    // Keep the end of the list in view, unless the reader has scrolled up to read.
    afterRenderEffect(() => {
      const lines = this.chat.lines();
      const el = this.scroller()?.nativeElement;
      if (!el) return;
      const last = lines.at(-1);
      const added = !!last && last.id !== this.newest;
      this.newest = last?.id;
      if (this.atEnd || (added && last.mine)) {
        el.scrollTop = el.scrollHeight;
        this.atEnd = true;
        untracked(() => this.below.set(false));
      } else if (added) untracked(() => this.below.set(true));
    });

    this.fitToScreen();
  }

  /**
   * Over the whole screen, the panel is sized to the part of the screen the on-screen keyboard
   * leaves free — otherwise a phone's keyboard covers the text box. And the page behind does not
   * scroll.
   */
  private fitToScreen() {
    const view = window.visualViewport;
    const root = document.documentElement;
    const covering = computed(() => this.chat.available() && this.chat.open() && !this.chat.wide());
    const fit = () => {
      const panel = this.panel()?.nativeElement;
      if (!panel || !view) return;
      panel.style.setProperty('--seen-top', `${view.offsetTop}px`);
      panel.style.setProperty('--seen-height', `${view.height}px`);
    };
    effect((onCleanup) => {
      if (!covering() || !this.panel()) return;
      root.classList.add('chat-covers');
      fit();
      view?.addEventListener('resize', fit);
      view?.addEventListener('scroll', fit);
      onCleanup(() => {
        root.classList.remove('chat-covers');
        view?.removeEventListener('resize', fit);
        view?.removeEventListener('scroll', fit);
        const panel = this.panel()?.nativeElement;
        panel?.style.removeProperty('--seen-top');
        panel?.style.removeProperty('--seen-height');
      });
    });
    inject(DestroyRef).onDestroy(() => root.classList.remove('chat-covers'));
  }

  protected show() {
    this.chat.open.set(true);
  }

  protected close() {
    this.backToLauncher = true;
    this.chat.open.set(false);
  }

  protected onScroll() {
    const el = this.scroller()?.nativeElement;
    if (!el) return;
    this.atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END_PX;
    if (this.atEnd) this.below.set(false);
  }

  protected toEnd() {
    const el = this.scroller()?.nativeElement;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    this.atEnd = true;
    this.below.set(false);
  }

  protected type(text: string) {
    this.chat.draft.set(text);
    if (this.chat.error() === 'send') this.chat.error.set(null);
  }

  protected send(event: Event) {
    event.preventDefault();
    void this.chat.send();
    // the keyboard stays up for the next message
    this.box()?.nativeElement.focus({ preventScroll: true });
  }

  protected toggleMenu(id: string) {
    this.menuFor.update((open) => (open === id ? null : id));
  }

  protected remove(line: ChatLine) {
    this.menuFor.set(null);
    void this.chat.remove(line.id);
  }

  protected mute(line: ChatLine) {
    this.menuFor.set(null);
    void this.chat.mute(line.uid, true);
  }

  protected unmute(uid: string) {
    void this.chat.mute(uid, false);
  }

  protected time(at: number): string {
    return clock.format(at);
  }
}
