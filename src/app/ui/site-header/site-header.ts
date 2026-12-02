import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Backend } from '../../core/backend';
import { I18n } from '../../i18n/i18n';
import { LangSwitch } from '../lang-switch/lang-switch';
import { Wordmark } from '../wordmark/wordmark';

@Component({
  selector: 'app-site-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LangSwitch, Wordmark],
  styleUrl: './site-header.css',
  templateUrl: './site-header.html',
})
export class SiteHeader {
  protected readonly t = inject(I18n).t;
  protected readonly isLocal = inject(Backend).isLocal;
}
