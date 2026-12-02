import { Injectable, effect, signal } from '@angular/core';
import en from './en.json';
import ka from './ka.json';

export type Lang = 'ka' | 'en';
export type Key = keyof typeof ka;

const DICTS: Record<Lang, Record<string, string>> = { ka, en };
const STORAGE_KEY = 'lang';

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'ka' || saved === 'en') return saved;
  } catch {
    /* storage unavailable */
  }
  return 'ka';
}

/** Texts live in ka.json / en.json. Missing English keys fall back to Georgian. */
@Injectable({ providedIn: 'root' })
export class I18n {
  readonly langs: Lang[] = ['ka', 'en'];
  readonly lang = signal<Lang>(initialLang());

  constructor() {
    effect(() => {
      const lang = this.lang();
      document.documentElement.lang = lang;
      try {
        localStorage.setItem(STORAGE_KEY, lang);
      } catch {
        /* storage unavailable */
      }
    });
  }

  /** Reads the language signal, so templates re-render when it changes. */
  readonly t = (key: Key, params?: Record<string, string | number>): string => {
    const dict = DICTS[this.lang()];
    let text = (params?.['n'] === 1 ? dict[key + '_one'] : undefined) ?? dict[key] ?? ka[key];
    for (const [k, v] of Object.entries(params ?? {})) text = text.replaceAll(`{${k}}`, String(v));
    return text;
  };
}
