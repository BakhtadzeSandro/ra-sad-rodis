import {
  ChangeDetectionStrategy,
  Component,
  WritableSignal,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Backend } from '../../../core/backend';
import { ChatStore } from '../../../core/chat-store';
import { DEMO_QUERY } from '../../../core/demo';
import { savedHostKey } from '../../../core/host-key';
import { TimerSeconds } from '../../../core/models';
import { initial } from '../../../core/names';
import { SessionStore } from '../../../core/session-store';
import { I18n } from '../../../i18n/i18n';
import { Icon } from '../../../ui/icon/icon';
import { SiteHeader } from '../../../ui/site-header/site-header';

const FRESH_MS = 8000;

/** Host's view before the game: invite, timer settings, who has joined. */
@Component({
  selector: 'app-lobby',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, SiteHeader],
  styleUrl: './lobby.css',
  templateUrl: './lobby.html',
})
export class Lobby {
  protected readonly store = inject(SessionStore);
  protected readonly chat = inject(ChatStore);
  protected readonly t = inject(I18n).t;

  protected readonly session = computed(() => this.store.session()!);
  protected readonly durations: TimerSeconds[] = [45, 60, 90];
  private readonly isLocal = inject(Backend).isLocal;
  /** A demo session's link says so, or it would open as a real (unknown) code in a new tab. */
  protected readonly link = computed(
    () => `${location.origin}/s/${this.session().code}${this.isLocal ? DEMO_QUERY : ''}`,
  );
  protected readonly linkShown = computed(() => this.link().replace(/^https?:\/\//, ''));
  protected readonly codeParts = computed(() => {
    const code = this.session().code;
    return [code.slice(0, 3), code.slice(3)];
  });

  /** Lets the host take control from another device. Only offered where the key is known. */
  protected readonly hostLink = computed(() => {
    const key = savedHostKey(this.session().packId);
    return key ? `${this.link()}#host=${key}` : null;
  });

  protected readonly qr = signal<string | null>(null);
  protected readonly copied = signal(false);
  protected readonly hostCopied = signal(false);
  protected readonly starting = signal(false);
  /** uid of a player being taken out of the session. */
  protected readonly removing = signal<string | null>(null);
  protected readonly startFailed = signal(false);
  /** uid of the player who just arrived, highlighted for a few seconds. */
  protected readonly fresh = signal<string | null>(null);
  /** The code letter by letter, so a screen reader spells it instead of guessing a word. */
  protected readonly spelled = computed(() => [...(this.store.session()?.code ?? '')].join(' '));

  private known: Set<string> | null = null;
  private freshTimer?: ReturnType<typeof setTimeout>;
  private copiedTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    const title = inject(Title);
    effect(() => title.setTitle(`${this.session().title} — ${this.t('app.title')}`));

    effect(() => {
      const link = this.link();
      void import('qrcode')
        .then((m) =>
          (m.toDataURL ?? m.default.toDataURL)(link, {
            margin: 1,
            width: 224,
            color: { dark: '#191816', light: '#f4f1ea' },
          }),
        )
        .then((url) => this.qr.set(url))
        .catch((err) => console.error(err));
    });

    effect(() => {
      const uids = this.store.players().map((p) => p.uid);
      if (this.known) {
        const arrived = uids.filter((u) => !this.known!.has(u) && u !== this.store.uid());
        if (arrived.length) {
          this.fresh.set(arrived[arrived.length - 1]);
          clearTimeout(this.freshTimer);
          this.freshTimer = setTimeout(() => this.fresh.set(null), FRESH_MS);
        }
      }
      this.known = new Set(uids);
    });
  }

  protected readonly initial = initial;

  protected copy() {
    return this.toClipboard(this.link(), this.copied);
  }

  protected copyHostLink() {
    const link = this.hostLink();
    return link ? this.toClipboard(link, this.hostCopied) : undefined;
  }

  private async toClipboard(text: string, done: WritableSignal<boolean>) {
    try {
      await navigator.clipboard.writeText(text);
      done.set(true);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => done.set(false), 2000);
    } catch (err) {
      console.error(err);
    }
  }

  protected async remove(uid: string) {
    if (this.removing()) return;
    this.removing.set(uid);
    try {
      await this.store.removePlayer(uid);
    } catch (err) {
      console.error(err);
    } finally {
      this.removing.set(null);
    }
  }

  protected toggleTimer() {
    const timer = this.session().timer;
    void this.store.setTimer({ ...timer, enabled: !timer.enabled });
  }

  protected toggleChat() {
    void this.chat.setEnabled(!this.session().chat).catch((err) => console.error(err));
  }

  protected toggleChatLock() {
    void this.chat.setLock(!this.session().chatLock).catch((err) => console.error(err));
  }

  protected setSeconds(seconds: TimerSeconds) {
    void this.store.setTimer({ ...this.session().timer, seconds });
  }

  protected async start() {
    if (this.starting()) return;
    this.starting.set(true);
    this.startFailed.set(false);
    try {
      await this.store.start();
    } catch (err) {
      console.error(err);
      this.startFailed.set(true);
      this.starting.set(false);
    }
  }
}
