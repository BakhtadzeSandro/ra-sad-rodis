import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SessionStore } from '../../../core/session-store';
import { I18n } from '../../../i18n/i18n';
import { Icon } from '../../../ui/icon/icon';

/** Host-only controls under the game screen: start the timer, show the answer, move on. */
@Component({
  selector: 'app-host-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink],
  styleUrl: './host-bar.css',
  templateUrl: './host-bar.html',
  host: { role: 'region', '[attr.aria-label]': 't("hostbar.label")' },
})
export class HostBar {
  private readonly router = inject(Router);
  protected readonly store = inject(SessionStore);
  protected readonly t = inject(I18n).t;

  /** Seconds left on the timer, for the hint. */
  readonly remaining = input(0);

  protected readonly failed = signal(false);

  private readonly session = computed(() => this.store.session()!);
  private readonly current = computed(() => this.session().current!);
  protected readonly ended = computed(() => this.session().status === 'ended');
  protected readonly phase = computed(() => this.current().phase);
  protected readonly timerOn = computed(() => this.session().timer.enabled);
  protected readonly minute = computed(() => this.session().timer.seconds === 60);
  protected readonly first = computed(() => this.current().n <= 1);
  protected readonly last = computed(() => this.current().n >= this.session().total);

  protected readonly hint = computed(() => {
    if (this.failed() || this.store.autoRevealFailed()) return this.t('hostbar.err');
    if (this.ended()) return this.t('hostbar.hint.ended');
    switch (this.phase()) {
      case 'question':
        return this.t(this.timerOn() ? 'hostbar.hint.read' : 'hostbar.hint.noTimer');
      case 'timer':
        return this.t('hostbar.hint.timer', { n: this.remaining() });
      case 'answer':
        return this.t(this.last() ? 'hostbar.hint.last' : 'hostbar.hint.answer');
    }
  });

  protected async newSession() {
    this.failed.set(false);
    try {
      const code = await this.store.restart(this.t('host.name'));
      await this.router.navigate(['/s', code]);
    } catch (err) {
      console.error(err);
      this.failed.set(true);
    }
  }

  protected async run(action: 'back' | 'startTimer' | 'reveal' | 'next' | 'finish') {
    this.failed.set(false);
    try {
      await this.store[action]();
    } catch (err) {
      console.error(err);
      this.failed.set(true);
    }
  }
}
