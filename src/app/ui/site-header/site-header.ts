import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../i18n/i18n';
import { Wordmark } from '../wordmark/wordmark';

@Component({
  selector: 'app-site-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Wordmark],
  styleUrl: './site-header.css',
  templateUrl: './site-header.html',
})
export class SiteHeader {
  protected readonly i18n = inject(I18n);
}
