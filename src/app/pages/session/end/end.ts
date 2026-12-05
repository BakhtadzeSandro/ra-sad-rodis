import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionStore } from '../../../core/session-store';
import { I18n } from '../../../i18n/i18n';
import { DemoBadge } from '../../../ui/demo-badge/demo-badge';
import { Dock } from '../../../ui/dock/dock';
import { Icon } from '../../../ui/icon/icon';
import { LangSwitch } from '../../../ui/lang-switch/lang-switch';
import { Wordmark } from '../../../ui/wordmark/wordmark';
import { HostBar } from '../host-bar/host-bar';

/** Game over: the same closing screen for everyone, with the host bar for the host. */
@Component({
  selector: 'app-end',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DemoBadge, Dock, HostBar, Icon, LangSwitch, RouterLink, Wordmark],
  styleUrl: './end.css',
  templateUrl: './end.html',
})
export class End {
  protected readonly store = inject(SessionStore);
  protected readonly t = inject(I18n).t;

  protected readonly session = computed(() => this.store.session()!);
  protected readonly segments = computed(() => Array.from({ length: this.session().total }));
  /** How far the game got: less than the whole pack when the host ended it early. */
  protected readonly reached = computed(() => {
    const { current, total } = this.session();
    return Math.min(current?.n ?? total, total);
  });
  /** The count saved when the game ended, unless more are still listed (it was saved too soon). */
  protected readonly players = computed(() =>
    Math.max(this.session().playerCount ?? 0, this.store.players().length),
  );
  protected readonly minutes = computed(() => {
    const { startedAt, endedAt } = this.session();
    if (!startedAt || !endedAt) return null;
    return Math.max(1, Math.round((endedAt - startedAt) / 60_000));
  });
}
