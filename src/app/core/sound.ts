import { Injectable, signal } from '@angular/core';

const KEY = 'rsr:sound';

function saved(): boolean | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}

/** The two timer signals: a short beep when ten seconds are left, a long one when the time is up. */
@Injectable({ providedIn: 'root' })
export class Sound {
  /** What the person chose on this device; null until they touch the switch. */
  readonly choice = signal<boolean | null>(saved());
  private ctx?: AudioContext;

  set(on: boolean) {
    this.choice.set(on);
    try {
      localStorage.setItem(KEY, on ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
    // doubles as a preview, and as the click browsers want before a page may make sound
    if (on) this.play('warn');
  }

  /**
   * Call from a tap or a key press: browsers let a page make sound only after one, so without
   * this the first automatic signal of the game would be silent.
   */
  unlock() {
    try {
      const ctx = (this.ctx ??= new AudioContext());
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    } catch {
      /* no audio on this device */
    }
  }

  play(kind: 'warn' | 'end') {
    try {
      const ctx = (this.ctx ??= new AudioContext());
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const length = kind === 'warn' ? 0.16 : 0.7;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = kind === 'warn' ? 880 : 520;
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + length + 0.02);
    } catch {
      /* no audio on this device: the screen still shows the time */
    }
  }
}
