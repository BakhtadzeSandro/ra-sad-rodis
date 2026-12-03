import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Backend } from '../../core/backend';
import { I18n } from '../../i18n/i18n';

/** Says that nothing here is real: shown on every screen while the app runs in demo mode. */
@Component({
  selector: 'app-demo-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './demo-badge.css',
  template: `
    @if (isLocal) {
      <span class="badge" [title]="t('demo.hint')">
        <span class="long">{{ t('demo.badge') }}</span>
        <span class="short">{{ t('demo.short') }}</span>
      </span>
    }
  `,
})
export class DemoBadge {
  protected readonly t = inject(I18n).t;
  protected readonly isLocal = inject(Backend).isLocal;
}
