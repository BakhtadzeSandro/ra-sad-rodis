import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Stats } from './core/stats';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  template: '<router-outlet />',
})
export class App {
  constructor() {
    inject(Stats); // starts counting visits, whichever page was opened first
  }
}
