import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionStore } from '../../../core/session-store';
import { I18n } from '../../../i18n/i18n';
import { Icon } from '../../../ui/icon/icon';
import { LangSwitch } from '../../../ui/lang-switch/lang-switch';
import { Wordmark } from '../../../ui/wordmark/wordmark';
import { HostBar } from '../host-bar/host-bar';

/** Game over: the same closing screen for everyone, with the host bar for the host. */
@Component({
  selector: 'app-end',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HostBar, Icon, LangSwitch, RouterLink, Wordmark],
  styleUrl: './end.css',
  templateUrl: './end.html',
})
export class End {
  protected readonly store = inject(SessionStore);
  protected readonly t = inject(I18n).t;

  protected readonly session = computed(() => this.store.session()!);
  protected readonly segments = computed(() => Array.from({ length: this.session().total }));
  protected readonly players = computed(
    () => this.session().playerCount ?? this.store.players().length,
  );
  protected readonly minutes = computed(() => {
    const { startedAt, endedAt } = this.session();
    if (!startedAt || !endedAt) return null;
    return Math.max(1, Math.round((endedAt - startedAt) / 60_000));
  });
}
