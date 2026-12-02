import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { SessionStore } from '../../../core/session-store';
import { I18n } from '../../../i18n/i18n';
import { Icon } from '../../../ui/icon/icon';

/** Host-only controls under the game screen: start the timer, show the answer, move on. */
@Component({
  selector: 'app-host-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  styleUrl: './host-bar.css',
  templateUrl: './host-bar.html',
  host: { role: 'region', '[attr.aria-label]': 't("hostbar.label")' },
})
export class HostBar {
  protected readonly store = inject(SessionStore);
  protected readonly t = inject(I18n).t;

  /** Seconds left on the timer, for the hint. */
  readonly remaining = input.required<number>();

  protected readonly failed = signal(false);

  private readonly session = computed(() => this.store.session()!);
  private readonly current = computed(() => this.session().current!);
  protected readonly phase = computed(() => this.current().phase);
  protected readonly timerOn = computed(() => this.session().timer.enabled);
  protected readonly minute = computed(() => this.session().timer.seconds === 60);
  protected readonly first = computed(() => this.current().n <= 1);
  protected readonly last = computed(() => this.current().n >= this.session().total);

  protected readonly hint = computed(() => {
    if (this.failed()) return this.t('hostbar.err');
    switch (this.phase()) {
      case 'question':
        return this.t(this.timerOn() ? 'hostbar.hint.read' : 'hostbar.hint.noTimer');
      case 'timer':
        return this.t('hostbar.hint.timer', { n: this.remaining() });
      case 'answer':
        return this.t(this.last() ? 'hostbar.hint.last' : 'hostbar.hint.answer');
    }
  });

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
