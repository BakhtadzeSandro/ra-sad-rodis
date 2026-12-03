import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { initial } from '../../../core/names';
import { SessionStore } from '../../../core/session-store';
import { I18n } from '../../../i18n/i18n';
import { DemoBadge } from '../../../ui/demo-badge/demo-badge';
import { Icon } from '../../../ui/icon/icon';
import { LangSwitch } from '../../../ui/lang-switch/lang-switch';
import { MinuteRing } from '../../../ui/minute-ring/minute-ring';
import { Wordmark } from '../../../ui/wordmark/wordmark';

const STACK = 6;

/** Player's view between joining and the host pressing Start. */
@Component({
  selector: 'app-waiting',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DemoBadge, Icon, LangSwitch, MinuteRing, Wordmark],
  styleUrl: './waiting.css',
  templateUrl: './waiting.html',
})
export class Waiting {
  protected readonly store = inject(SessionStore);
  protected readonly t = inject(I18n).t;
  private readonly router = inject(Router);

  protected readonly session = computed(() => this.store.session()!);
  protected readonly leaving = signal(false);

  /** Other players, newest last; we show a handful and count the rest. */
  private readonly others = computed(() =>
    this.store.players().filter((p) => p.uid !== this.store.uid()),
  );
  protected readonly stack = computed(() => this.others().slice(0, STACK));
  protected readonly extra = computed(() => Math.max(0, this.others().length - STACK));

  constructor() {
    const title = inject(Title);
    effect(() => title.setTitle(`${this.session().title} — ${this.t('app.title')}`));
  }

  protected readonly initial = initial;

  protected async leave() {
    if (this.leaving()) return;
    this.leaving.set(true);
    try {
      await this.store.leave();
    } catch (err) {
      console.error(err);
    }
    await this.router.navigate(['/']);
  }
}
