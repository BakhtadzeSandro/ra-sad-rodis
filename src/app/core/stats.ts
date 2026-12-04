import { Injectable, inject, isDevMode, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import type { Analytics } from 'firebase/analytics';
import { getApps, initializeApp } from 'firebase/app';
import { Backend } from './backend';
import { firebaseConfig } from './firebase-config';
import { remember, stored } from './storage';

const KEY = 'rsr:stats';
/** How long a page gets to put its own title on the tab before the view is reported. */
const TITLE_MS = 1000;

export type StatsEvent =
  | 'pack_loaded'
  | 'sample_loaded'
  | 'game_created'
  | 'game_joined'
  | 'game_started'
  | 'game_finished'
  | 'game_stopped';

type Ga = { api: typeof import('firebase/analytics'); analytics: Analytics };

/**
 * Visits and games, counted with Google Analytics — the "Analytics" page of the Firebase console.
 *
 * Google's script reports a page view by itself on every full page load, with the address and the
 * tab title; nothing on the page can change that. It does not notice page changes inside the app,
 * so those are reported from here, in the same form. Game events carry numbers only: no names,
 * no codes, no pack titles.
 *
 * Nothing is sent from the dev server, from automated browsers (the test scripts) or once a
 * visitor has switched counting off.
 */
@Injectable({ providedIn: 'root' })
export class Stats {
  private readonly isLocal = inject(Backend).isLocal;
  private ga: Promise<Ga | null> | null = null;
  private path = '';
  private pending?: ReturnType<typeof setTimeout>;

  /** `none`: nothing can be counted here, so there is nothing to tell the visitor either. */
  readonly state = signal<'none' | 'on' | 'off'>('none');

  constructor() {
    if (isDevMode() || navigator.webdriver) return;
    if (stored(KEY) === 'off') this.state.set('off');
    else this.ga = this.load();
    inject(Router).events.subscribe((e) => e instanceof NavigationEnd && this.view());
  }

  /** Demo games are not games: only real ones are counted. */
  event(name: StatsEvent, params: Record<string, number> = {}) {
    if (!this.isLocal) this.send(name, params);
  }

  /** The visitor's own switch. Off is remembered in this browser and removes Google's cookies. */
  async count(on: boolean) {
    remember(KEY, on ? null : 'off');
    if (!on) this.state.set('off');
    const ga = await (on ? (this.ga ??= this.load()) : this.ga);
    if (!ga) return on ? this.state.set('none') : undefined;
    ga.api.setAnalyticsCollectionEnabled(ga.analytics, on);
    if (on) this.state.set('on');
    else dropCookies();
  }

  /** A route change. The first one is the page load itself, which Google's script reports. */
  private view() {
    const { pathname, href } = location;
    const first = !this.path;
    const same = pathname === this.path;
    this.path = pathname;
    if (first || same) return;
    clearTimeout(this.pending);
    this.pending = setTimeout(
      () => this.send('page_view', { page_location: href, page_title: document.title }),
      TITLE_MS,
    );
  }

  private send(name: string, params: Record<string, string | number>) {
    void this.ga?.then((ga) => {
      if (ga && this.state() === 'on') ga.api.logEvent(ga.analytics, name, params);
    });
  }

  private async load(): Promise<Ga | null> {
    try {
      const api = await import('firebase/analytics');
      // no cookies or no IndexedDB (strict privacy settings, some in-app browsers)
      if (!(await api.isSupported())) return null;
      // in demo mode nothing else has started Firebase
      const analytics = api.getAnalytics(getApps()[0] ?? initializeApp(firebaseConfig));
      this.state.set('on');
      return { api, analytics };
    } catch (err) {
      console.warn('visits are not counted', err);
      return null;
    }
  }
}

/** Google Analytics keeps its visitor number in cookies named `_ga…`, set for the whole domain. */
function dropCookies() {
  const names = document.cookie
    .split(';')
    .map((c) => c.split('=')[0].trim())
    .filter((name) => name.startsWith('_ga'));
  const labels = location.hostname.split('.');
  const domains = labels.map((_, i) => labels.slice(i).join('.'));
  for (const name of names) {
    document.cookie = `${name}=; Max-Age=0; path=/`;
    for (const domain of domains) document.cookie = `${name}=; Max-Age=0; path=/; domain=${domain}`;
  }
}
