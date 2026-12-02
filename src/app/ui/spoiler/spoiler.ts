import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Grey bars standing in for text the admin must not read ahead of the players. */
@Component({
  selector: 'app-spoiler',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './spoiler.css',
  templateUrl: './spoiler.html',
})
export class Spoiler {
  /** Bar widths in percent, one per line. */
  readonly widths = input<number[]>([92, 58]);
  readonly label = input('კითხვის ტექსტი დამალულია');
}
