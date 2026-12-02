import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MinuteRing } from '../minute-ring/minute-ring';

/** Full-screen loader. */
@Component({
  selector: 'app-splash',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MinuteRing],
  styleUrl: './splash.css',
  templateUrl: './splash.html',
})
export class Splash {
  readonly text = input('');
}
