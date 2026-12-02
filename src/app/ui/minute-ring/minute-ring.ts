import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * idle  — nothing running (host is reading)
 * timer — counting down `remaining` of `seconds`
 * chase — a highlight running round the ring (waiting / loading)
 * deco  — static decoration with the last-10-seconds ticks lit
 */
export type RingMode = 'idle' | 'timer' | 'chase' | 'deco';

const TICKS = 60;

@Component({
  selector: 'app-minute-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './minute-ring.css',
  templateUrl: './minute-ring.html',
  host: {
    '[style.--size]': 'size() + "px"',
    '[style.--tick]': 'tickWidth() + "px"',
  },
})
export class MinuteRing {
  readonly mode = input<RingMode>('idle');
  readonly size = input(360);
  readonly tickWidth = input(4);
  readonly tickHeight = input(18);
  readonly tickLong = input(30);
  /** Timer length; the long ticks always mark its last 10 seconds. */
  readonly seconds = input(60);
  readonly remaining = input(0);
  /** Extra rotation in degrees, for decorative placement. */
  readonly rotate = input(0);

  protected readonly ticks = computed(() => {
    const mode = this.mode();
    const seconds = this.seconds();
    const remaining = Math.max(0, Math.min(seconds, this.remaining()));
    const longFrom = TICKS - Math.round((10 * TICKS) / seconds);
    const spent = Math.round((TICKS * (seconds - remaining)) / seconds);
    const hot = remaining <= 10;

    return Array.from({ length: TICKS }, (_, i) => {
      const long = i >= longFrom;
      let color = 'var(--line-3)';
      if (mode === 'deco') color = long ? 'var(--accent)' : 'var(--line)';
      else if (mode === 'chase') color = 'var(--line)';
      else if (mode === 'timer')
        color = i < spent ? 'var(--ring-spent)' : hot ? 'var(--hot)' : 'var(--accent)';
      return {
        height: long ? this.tickLong() : this.tickHeight(),
        transform: `rotate(${i * 6 + this.rotate()}deg)`,
        color,
        delay: mode === 'chase' ? `${(i * 0.05 - 3).toFixed(2)}s` : null,
      };
    });
  });
}
