import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Stats } from '../../core/stats';
import { I18n } from '../../i18n/i18n';

/** One quiet line saying that visits are counted, with the switch to stop that. */
@Component({
  selector: 'app-stats-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './stats-note.css',
  template: `
    @if (stats.state() !== 'none') {
      <p>
        {{ t(on() ? 'stats.on' : 'stats.off') }}
        <button type="button" (click)="stats.count(!on())">
          {{ t(on() ? 'stats.turnOff' : 'stats.turnOn') }}
        </button>
      </p>
    }
  `,
})
export class StatsNote {
  protected readonly t = inject(I18n).t;
  protected readonly stats = inject(Stats);
  protected readonly on = computed(() => this.stats.state() === 'on');
}
