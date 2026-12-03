import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DemoBadge } from '../demo-badge/demo-badge';
import { LangSwitch } from '../lang-switch/lang-switch';
import { Wordmark } from '../wordmark/wordmark';

@Component({
  selector: 'app-site-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DemoBadge, LangSwitch, Wordmark],
  styleUrl: './site-header.css',
  templateUrl: './site-header.html',
})
export class SiteHeader {}
