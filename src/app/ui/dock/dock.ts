import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/**
 * Marks what is fixed to the bottom of the game screen (the timer, the host bar) and tells the
 * page how tall it is, as `--dock-h`. The chat button floats just above it.
 */
@Directive({ selector: '[appDock]' })
export class Dock {
  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--dock-h', `${el.offsetHeight}px`);
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    measure();
    inject(DestroyRef).onDestroy(() => {
      watcher.disconnect();
      root.style.removeProperty('--dock-h');
    });
  }
}
