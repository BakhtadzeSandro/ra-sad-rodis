import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Backend } from './backend';

const TICK_MS = 250;

/**
 * Runs `tick` on a steady beat. A worker is used because browsers slow page timers
 * right down in background tabs, and the host's tab is often behind their voice call.
 */
function startTicker(tick: () => void): () => void {
  try {
    const url = URL.createObjectURL(
      new Blob([`setInterval(() => postMessage(0), ${TICK_MS})`], { type: 'text/javascript' }),
    );
    const worker = new Worker(url);
    worker.onmessage = tick;
    return () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
  } catch {
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }
}

/** Server-aligned "now" as a signal, for countdowns. Provide it where it is needed; it stops with its owner. */
@Injectable()
export class Clock {
  private readonly backend = inject(Backend);
  readonly now = signal(this.backend.now());

  constructor() {
    const stop = startTicker(() => this.now.set(this.backend.now()));
    inject(DestroyRef).onDestroy(stop);
  }
}
