import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { CODE_ALPHABET, CODE_LENGTH } from '../../core/models';

/** Pulls a session code out of whatever was typed or pasted — "7q4-k2m" or a whole invite link. */
/** Why a typed character was dropped: codes never use it, or it isn't a Latin letter or digit at all. */
export type Rejected = 'lookalike' | 'other' | null;

export function cleanCode(raw: string): { code: string; rejected: Rejected } {
  const fromLink = /\/s\/([^/?#\s]+)/.exec(raw);
  const upper = (fromLink ? fromLink[1] : raw).toUpperCase();
  let code = '';
  let rejected: Rejected = null;
  for (const ch of upper) {
    if (CODE_ALPHABET.includes(ch)) code += ch;
    else if ('01OI'.includes(ch)) rejected ??= 'lookalike';
    else if (!/[\s\-·._]/.test(ch)) rejected = 'other';
  }
  return { code: code.slice(0, CODE_LENGTH), rejected };
}

/**
 * Six boxes backed by one real text field, so typing, paste, backspace and
 * phone keyboards all behave the way a normal input does.
 */
@Component({
  selector: 'app-code-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './code-input.css',
  templateUrl: './code-input.html',
})
export class CodeInput {
  readonly value = model('');
  readonly label = input.required<string>();
  readonly locked = input(false);
  readonly invalid = input(false);
  /** Fires when a character that can never be part of a code was typed (e.g. a Georgian letter). */
  readonly rejected = output<Rejected>();

  protected readonly focused = signal(false);
  protected readonly boxes = computed(() => {
    const value = this.value();
    const active = this.focused() && !this.locked() ? Math.min(value.length, CODE_LENGTH - 1) : -1;
    return Array.from({ length: CODE_LENGTH }, (_, i) => ({
      ch: value[i] ?? '',
      active: i === active,
    }));
  });

  protected onInput(el: HTMLInputElement) {
    const { code, rejected } = cleanCode(el.value);
    el.value = code;
    this.value.set(code);
    this.rejected.emit(rejected);
  }
}
