import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'check'
  | 'upload'
  | 'lock'
  | 'warn'
  | 'image'
  | 'doc'
  | 'down'
  | 'up'
  | 'hidden'
  | 'right'
  | 'copy'
  | 'timer'
  | 'left'
  | 'play'
  | 'eye'
  | 'flag'
  | 'key'
  | 'sound'
  | 'mute'
  | 'more'
  | 'reset'
  | 'chat'
  | 'send'
  | 'x';

@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './icon.css',
  templateUrl: './icon.html',
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(18);
  readonly stroke = input(1.75);
}
