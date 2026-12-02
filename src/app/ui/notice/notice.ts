import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LangSwitch } from '../lang-switch/lang-switch';
import { Wordmark } from '../wordmark/wordmark';

/** Full-screen message with one way out (wrong code, game already over…). */
@Component({
  selector: 'app-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LangSwitch, Wordmark],
  styleUrl: './notice.css',
  templateUrl: './notice.html',
})
export class Notice {
  readonly text = input.required<string>();
  readonly action = input('');
  readonly link = input('/');
}
