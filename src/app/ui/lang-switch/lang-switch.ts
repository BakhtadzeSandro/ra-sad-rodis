import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18n } from '../../i18n/i18n';

@Component({
  selector: 'app-lang-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './lang-switch.css',
  templateUrl: './lang-switch.html',
  host: { role: 'group', '[attr.aria-label]': 'i18n.t("lang.label")' },
})
export class LangSwitch {
  protected readonly i18n = inject(I18n);
}
