import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-wordmark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './wordmark.css',
  templateUrl: './wordmark.html',
})
export class Wordmark {}
