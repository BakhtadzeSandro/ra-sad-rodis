import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { Clock } from '../../core/clock';
import { SessionStore } from '../../core/session-store';
import { I18n } from '../../i18n/i18n';
import { cleanCode } from '../../ui/code-input/code-input';
import { Notice } from '../../ui/notice/notice';
import { Splash } from '../../ui/splash/splash';
import { JoinPage } from '../join/join-page';
import { Game } from './game/game';
import { End } from './end/end';
import { Lobby } from './lobby/lobby';
import { Waiting } from './waiting/waiting';

type View = 'loading' | 'notFound' | 'ended' | 'end' | 'join' | 'lobby' | 'waiting' | 'live';

/** /s/CODE — one address for the whole game; what it shows depends on who you are and how far the game is. */
@Component({
  selector: 'app-session-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [End, Game, JoinPage, Lobby, Notice, Splash, Waiting],
  providers: [Clock, SessionStore],
  styleUrl: './session-page.css',
  templateUrl: './session-page.html',
})
export class SessionPage {
  protected readonly store = inject(SessionStore);
  protected readonly t = inject(I18n).t;

  /** Route parameter. */
  readonly code = input.required<string>();
  protected readonly cleanCode = computed(() => cleanCode(this.code()).code);

  protected readonly view = computed<View>(() => {
    const state = this.store.state();
    const session = this.store.session();
    if (state === 'loading') return 'loading';
    if (state === 'notFound' || !session) return 'notFound';
    if (session.status === 'ended') return this.store.isHost() || this.store.me() ? 'end' : 'ended';
    if (this.store.isHost()) return session.status === 'lobby' ? 'lobby' : 'live';
    if (!this.store.me()) return 'join';
    return session.status === 'lobby' ? 'waiting' : 'live';
  });

  constructor() {
    effect(() => {
      const code = this.cleanCode();
      untracked(() => void this.store.open(code));
    });
  }
}
