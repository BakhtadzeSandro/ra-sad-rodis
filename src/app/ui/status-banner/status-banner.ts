import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from '../icon/icon';

/** A pill at the top of the screen for things that are wrong right now: no internet, host away. */
@Component({
  selector: 'app-status-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  styleUrl: './status-banner.css',
  templateUrl: './status-banner.html',
  host: { role: 'status' },
})
export class StatusBanner {
  readonly text = input.required<string>();
}
