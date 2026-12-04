import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { Backend } from '../../core/backend';
import { CODE_LENGTH, NAME_MAX } from '../../core/models';
import { Stats } from '../../core/stats';
import { I18n, Key } from '../../i18n/i18n';
import { CodeInput, Rejected } from '../../ui/code-input/code-input';
import { DemoBadge } from '../../ui/demo-badge/demo-badge';
import { Icon } from '../../ui/icon/icon';
import { LangSwitch } from '../../ui/lang-switch/lang-switch';
import { MinuteRing } from '../../ui/minute-ring/minute-ring';
import { StatsNote } from '../../ui/stats-note/stats-note';

const NAME_KEY = 'rsr:name';
type JoinError = 'codeShort' | 'code' | 'ended' | 'name' | 'failed';

/** Code + name. Used as the home page, and inside /s/CODE where the code comes from the link. */
@Component({
  selector: 'app-join-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, CodeInput, DemoBadge, Icon, LangSwitch, MinuteRing, StatsNote],
  styleUrl: './join-page.css',
  templateUrl: './join-page.html',
})
export class JoinPage {
  private readonly backend = inject(Backend);
  private readonly router = inject(Router);
  private readonly stats = inject(Stats);
  protected readonly t = inject(I18n).t;
  protected readonly nameMax = NAME_MAX;

  /** Set when the code came from an invite link. */
  readonly code = input<string | null>(null);

  protected readonly typed = signal('');
  protected readonly name = signal(savedName());
  protected readonly busy = signal(false);
  protected readonly error = signal<JoinError | null>(null);
  protected readonly rejected = signal<Rejected>(null);

  protected readonly shownCode = computed(() => this.code() ?? this.typed());
  protected readonly codeError = computed(
    () => this.error() === 'code' || this.error() === 'codeShort' || this.error() === 'ended',
  );
  protected readonly errorKey = computed(() =>
    this.error() ? (`join.err.${this.error()}` as Key) : null,
  );

  constructor() {
    const title = inject(Title);
    effect(() => title.setTitle(`${this.t('join.pageTitle')} — ${this.t('app.title')}`));
  }

  protected onCode(value: string) {
    this.typed.set(value);
    if (this.codeError()) this.error.set(null);
  }

  protected onName(value: string) {
    this.name.set(value);
    if (this.error() === 'name') this.error.set(null);
  }

  protected async submit(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    const code = this.shownCode();
    const name = this.name().trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);
    if (code.length < CODE_LENGTH) return this.error.set('codeShort');
    if (!name) return this.error.set('name');

    this.busy.set(true);
    this.error.set(null);
    try {
      if (!this.backend.user()) await this.backend.signIn();
      const id = await this.backend.findSession(code);
      const session = id ? await this.backend.getSession(id) : null;
      if (!id || !session) return this.error.set('code');
      if (session.status === 'ended') return this.error.set('ended');
      await this.backend.join(id, name);
      this.stats.event('game_joined');
      try {
        localStorage.setItem(NAME_KEY, name);
      } catch {
        /* storage unavailable */
      }
      await this.router.navigate(['/s', code]);
    } catch (err) {
      console.error(err);
      this.error.set('failed');
    } finally {
      this.busy.set(false);
    }
  }
}

function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}
