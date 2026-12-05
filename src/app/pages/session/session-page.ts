import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  signal,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { ChatStore } from '../../core/chat-store';
import { Clock } from '../../core/clock';
import { hostKeyFromHash } from '../../core/host-key';
import { SessionStore } from '../../core/session-store';
import { stored } from '../../core/storage';
import { I18n } from '../../i18n/i18n';
import { cleanCode } from '../../ui/code-input/code-input';
import { StatusBanner } from '../../ui/status-banner/status-banner';
import { Notice } from '../../ui/notice/notice';
import { Splash } from '../../ui/splash/splash';
import { JoinPage } from '../join/join-page';
import { Chat } from './chat/chat';
import { Game } from './game/game';
import { End } from './end/end';
import { Lobby } from './lobby/lobby';
import { Waiting } from './waiting/waiting';

type View = 'loading' | 'notFound' | 'ended' | 'end' | 'join' | 'lobby' | 'waiting' | 'live';

/** /s/CODE — one address for the whole game; what it shows depends on who you are and how far the game is. */
@Component({
  selector: 'app-session-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusBanner, Chat, End, Game, JoinPage, Lobby, Notice, Splash, Waiting],
  providers: [Clock, SessionStore, ChatStore],
  host: {
    '[class.chat-on]': 'chat.available()',
    '[class.chat-open]': 'chat.available() && chat.open()',
  },
  styleUrl: './session-page.css',
  templateUrl: './session-page.html',
})
export class SessionPage {
  protected readonly store = inject(SessionStore);
  protected readonly chat = inject(ChatStore);
  protected readonly t = inject(I18n).t;
  /** The chat is over the whole screen: what is behind it can be neither clicked nor tabbed to. */
  protected readonly covered = computed(
    () => this.chat.available() && this.chat.open() && !this.chat.wide(),
  );

  /** Route parameter. */
  readonly code = input.required<string>();
  protected readonly cleanCode = computed(() => cleanCode(this.code()).code);

  protected readonly view = computed<View>(() => {
    const state = this.store.state();
    const session = this.store.session();
    if (state === 'loading') return 'loading';
    if (state === 'notFound' || !session) return 'notFound';
    // who is in the session is not known yet — don't flash the join form at someone already in
    if (!this.store.isHost() && !this.store.playersLoaded()) return 'loading';
    if (session.status === 'ended') return this.store.isHost() || this.store.me() ? 'end' : 'ended';
    if (this.store.isHost()) return session.status === 'lobby' ? 'lobby' : 'live';
    if (!this.store.me()) return 'join';
    return session.status === 'lobby' ? 'waiting' : 'live';
  });

  private readonly offline = signal(!navigator.onLine);

  /** What is wrong right now, if anything. */
  protected readonly trouble = computed(() => {
    if (this.offline()) return this.t('status.offline');
    const view = this.view();
    if ((view === 'waiting' || view === 'live') && !this.store.isHost() && !this.store.hostOnline())
      return this.t('status.hostAway');
    return null;
  });

  constructor() {
    const update = () => this.offline.set(!navigator.onLine);
    addEventListener('online', update);
    addEventListener('offline', update);
    // Closing the host's tab by accident stops the game for everyone: ask first.
    const confirmLeave = (e: BeforeUnloadEvent) => {
      if (!this.store.isHost() || this.store.session()?.status !== 'live') return;
      e.preventDefault();
      e.returnValue = true;
    };
    addEventListener('beforeunload', confirmLeave);
    inject(DestroyRef).onDestroy(() => {
      removeEventListener('online', update);
      removeEventListener('offline', update);
      removeEventListener('beforeunload', confirmLeave);
    });

    effect(() => {
      const code = this.cleanCode();
      untracked(() => {
        // a host link carries its key after "#"; take it out of the address bar straight away
        const key = hostKeyFromHash(location.hash);
        if (key) history.replaceState(history.state, '', location.pathname + location.search);
        const name = stored('rsr:name') || this.t('host.name');
        void this.store.open(code, key ? { key, name } : undefined);
      });
    });
  }
}
