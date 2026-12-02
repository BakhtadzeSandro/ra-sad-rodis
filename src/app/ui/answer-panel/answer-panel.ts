import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Current } from '../../core/models';
import { I18n } from '../../i18n/i18n';

const URL_RE = /^https?:\/\/\S+$/;

/** The amber panel everyone sees once the answer is revealed. */
@Component({
  selector: 'app-answer-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './answer-panel.css',
  templateUrl: './answer-panel.html',
})
export class AnswerPanel {
  protected readonly t = inject(I18n).t;

  readonly answer = input.required<NonNullable<Current['answer']>>();
  /** Answer image; null while it loads or when there is none. */
  readonly image = input<string | null>(null);

  /** Short answers are shouted; the size is picked so that no word has to be broken in the narrow panel. */
  protected readonly size = computed(() => {
    const text = this.answer().answer;
    const longest = Math.max(0, ...text.split(/\s+/).map((w) => w.length));
    if (text.length <= 24 && longest <= 8) return 'xl';
    return text.length <= 48 && longest <= 14 ? 'lg' : 'md';
  });

  protected readonly isUrl = (s: string) => URL_RE.test(s);
}
