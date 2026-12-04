import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Backend } from '../../core/backend';
import { newHostKey, rememberHostKey } from '../../core/host-key';
import { linkify } from '../../core/links';
import { NAME_MAX } from '../../core/models';
import type { ParsedItem, ParsedPack, Warning } from '../../core/parse-pack';
import { reloadIfStale } from '../../core/stale';
import { Stats } from '../../core/stats';
import { remember, stored } from '../../core/storage';
import { I18n, Key } from '../../i18n/i18n';
import { Icon } from '../../ui/icon/icon';
import { SiteHeader } from '../../ui/site-header/site-header';
import { Spoiler } from '../../ui/spoiler/spoiler';
import { StatsNote } from '../../ui/stats-note/stats-note';

type Filter = 'all' | 'handout' | 'warn';
type UploadError = 'doc' | 'type' | 'tooBig' | 'noQuestions' | 'failed' | 'sample';
/** A made-up pack that comes with the site, for trying a game without a file of one's own. */
const SAMPLE_URL = '/demo-pack.docx';

const MAX_FILE = 20 * 1024 * 1024;
const MIN_READING_MS = 450; // long enough that the loader never just flashes
const PREVIEW_ROWS = 8;

const NAME_KEY = 'rsr:name';

@Component({
  selector: 'app-host-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, SiteHeader, Spoiler, StatsNote],
  templateUrl: './host-page.html',
  styleUrl: './host-page.css',
  host: {
    // a file dropped outside the dropzone must not navigate the tab away
    '(window:dragover)': '$event.preventDefault()',
    '(window:drop)': '$event.preventDefault()',
  },
})
export class HostPage {
  private readonly backend = inject(Backend);
  private readonly router = inject(Router);
  private readonly stats = inject(Stats);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');
  private readonly review = viewChild.required<ElementRef<HTMLElement>>('review');

  protected readonly pack = signal<ParsedPack | null>(null);
  protected readonly file = signal<{ name: string; size: string; at: Date } | null>(null);
  /** File name while a file is being read. */
  protected readonly reading = signal<string | null>(null);
  /** Why the last file was turned down, and which file that was. */
  protected readonly error = signal<{ kind: UploadError; name: string } | null>(null);
  protected readonly dragging = signal(false);

  protected readonly showAll = signal(false);
  protected readonly filter = signal<Filter>('all');
  protected readonly showRest = signal(false);
  protected readonly expanded = signal<ReadonlySet<number>>(new Set());
  protected readonly name = signal('');
  protected readonly creating = signal(false);
  protected readonly createError = signal<'pack.createErr' | null>(null);
  /** How the host appears in the player list; shared with the join form's saved name. */
  protected readonly hostName = signal(stored(NAME_KEY) ?? '');
  protected readonly nameMax = NAME_MAX;
  private saved?: { pack: ParsedPack; title: string; id: string };
  protected readonly skeletonRows = [0, 1, 2, 3, 4];
  protected readonly filters: { id: Filter; key: Key }[] = [
    { id: 'all', key: 'filter.all' },
    { id: 'handout', key: 'filter.handout' },
    { id: 'warn', key: 'filter.warn' },
  ];

  protected readonly items = computed(() => this.pack()?.items ?? []);
  protected readonly counts = computed(() => {
    const items = this.items();
    return {
      all: items.length,
      handout: items.filter(hasHandout).length,
      warn: items.filter((it) => it.warnings.length).length,
    };
  });
  private readonly filtered = computed(() => {
    const f = this.filter();
    const items = this.items();
    if (f === 'handout') return items.filter(hasHandout);
    if (f === 'warn') return items.filter((it) => it.warnings.length);
    return items;
  });
  private readonly collapsed = computed(
    () => this.filter() === 'all' && !this.showRest() && this.filtered().length > PREVIEW_ROWS + 2,
  );
  protected readonly rows = computed(() =>
    this.collapsed() ? this.filtered().slice(0, PREVIEW_ROWS) : this.filtered(),
  );
  protected readonly rest = computed(() => {
    if (!this.collapsed()) return null;
    const rest = this.filtered().slice(PREVIEW_ROWS);
    return {
      range: `${pad(rest[0].q.n)}–${pad(rest[rest.length - 1].q.n)}`,
      count: rest.length,
      clean: rest.every((it) => !it.warnings.length),
    };
  });
  protected readonly uploadedAt = computed(() => {
    const locale = this.i18n.lang() === 'ka' ? 'ka-GE' : 'en-GB';
    return (
      this.file()?.at.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }) ?? ''
    );
  });

  private dragDepth = 0;
  private readToken = 0;

  constructor() {
    const title = inject(Title);
    effect(() => title.setTitle(`${this.t('host.pageTitle')} — ${this.t('app.title')}`));
  }

  // ── File handling ────────────────────────────────────────
  protected browse() {
    this.fileInput().nativeElement.click();
  }

  protected onPicked(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ''; // so picking the same file again still fires `change`
    if (file) void this.load(file);
  }

  protected onDragEnter(e: DragEvent) {
    if (!e.dataTransfer?.types.includes('Files')) return;
    this.dragDepth++;
    this.dragging.set(true);
  }

  protected onDragLeave() {
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (!this.dragDepth) this.dragging.set(false);
  }

  protected onDrop(e: DragEvent) {
    e.preventDefault();
    this.dragDepth = 0;
    this.dragging.set(false);
    const file = e.dataTransfer?.files[0];
    if (file && !this.reading()) void this.load(file);
  }

  protected readonly sampleUrl = SAMPLE_URL;
  protected readonly sampleFile = computed(() => `${this.t('sample.name')}.docx`);

  /** Reads the sample pack exactly as if it had been dropped on the page. */
  protected async trySample() {
    if (this.reading()) return;
    const name = this.sampleFile();
    this.error.set(null);
    this.reading.set(name);
    let file: File;
    try {
      const res = await fetch(SAMPLE_URL);
      // an address the site does not know is answered with the page itself, not with an error
      if (!res.ok || res.headers.get('content-type')?.includes('text/html'))
        throw new Error(`sample pack: HTTP ${res.status}`);
      file = new File([await res.blob()], name);
    } catch (err) {
      console.error(err);
      this.reading.set(null);
      return this.error.set({ kind: 'sample', name });
    }
    await this.load(file, true);
  }

  private async load(file: File, sample = false) {
    const fail = (kind: UploadError) => this.error.set({ kind, name: file.name });
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'doc') return fail('doc');
    if (ext !== 'docx') return fail('type');
    if (file.size > MAX_FILE) return fail('tooBig');

    const token = ++this.readToken;
    const started = performance.now();
    this.error.set(null);
    this.reading.set(file.name);
    let pack: ParsedPack | null = null;
    try {
      const { readDocx } = await import('../../core/docx');
      pack = await readDocx(file);
    } catch (err) {
      console.error(err);
      // the site was updated while this page was open: the reader is fetched again with the page
      if (reloadIfStale(err)) return;
    }
    await new Promise((r) =>
      setTimeout(r, Math.max(0, MIN_READING_MS - (performance.now() - started))),
    );
    if (token !== this.readToken) return; // a newer file replaced this one

    this.reading.set(null);
    if (!pack) return fail('failed');
    if (!pack.items.length) return fail('noQuestions');

    this.stats.event(sample ? 'sample_loaded' : 'pack_loaded', { questions: pack.items.length });
    this.pack.set(pack);
    this.file.set({ name: file.name, size: formatSize(file.size), at: new Date() });
    this.name.set([pack.title, pack.subtitle].filter(Boolean).join(' — ').slice(0, 80));
    this.showAll.set(false);
    this.filter.set('all');
    this.showRest.set(false);
    this.expanded.set(new Set());

    // on narrow screens the results sit below the format guide — bring them into view
    requestAnimationFrame(() => {
      const el = this.review().nativeElement;
      if (el.getBoundingClientRect().top > innerHeight * 0.6)
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // ── Session ──────────────────────────────────────────────
  protected async createSession() {
    const pack = this.pack();
    if (!pack || this.creating()) return;
    this.creating.set(true);
    this.createError.set(null);
    try {
      await this.backend.signIn();
      const title = this.name().trim() || pack.title || this.file()?.name || '';
      // a retry after a failed attempt reuses the upload instead of storing the pack twice
      if (this.saved?.pack !== pack || this.saved.title !== title) {
        const hostKey = newHostKey();
        const id = await this.backend.savePack(pack, title, hostKey);
        rememberHostKey(id, hostKey);
        this.saved = { pack, title, id };
      }
      const packId = this.saved.id;
      const session = await this.backend.createSession({
        packId,
        title,
        ...(pack.authors ? { authors: pack.authors } : {}),
        total: pack.items.length,
        handoutCount: this.counts().handout,
      });
      // the host plays too, so they are in the player list from the start
      const typed = this.hostName().trim().slice(0, NAME_MAX);
      if (typed) remember(NAME_KEY, typed);
      const hostName = typed || this.t('host.name');
      await this.backend.join(session.id, hostName);
      this.stats.event('game_created', { questions: pack.items.length });
      // housekeeping: this browser's packs and sessions from long ago
      void this.backend.cleanUp().catch((err) => console.error(err));
      await this.router.navigate(['/s', session.code]);
    } catch (err) {
      console.error(err);
      this.createError.set('pack.createErr');
      this.creating.set(false);
    }
  }

  // ── Review ───────────────────────────────────────────────
  protected toggle(n: number) {
    const next = new Set(this.expanded());
    if (!next.delete(n)) next.add(n);
    this.expanded.set(next);
  }

  protected readonly pad = pad;
  protected readonly linkify = linkify;
  protected readonly errKey = (e: UploadError) => `err.${e}` as Key;
  protected readonly warnKey = (w: Warning) => `warn.${w}` as Key;
  protected readonly warnHelpKey = (w: Warning) => `warn.${w}.help` as Key;

  /** Bar widths that don't depend on the real text, so they leak nothing about it. */
  protected bars(n: number, lines: number): number[] {
    return Array.from({ length: lines }, (_, i) =>
      i === lines - 1 ? 40 + ((n * 13 + i * 7) % 32) : 88 + ((n * 7 + i * 5) % 10),
    );
  }

  /** "ტრიპლეტი · 3 ნაწილი" — shows that the question will be played part by part. */
  protected blitzLabel(parts: number): string {
    const kind = parts === 2 ? 'blitz.duplet' : parts === 3 ? 'blitz.triplet' : 'blitz.other';
    return `${this.t(kind)} · ${this.t('blitz.parts', { n: parts })}`;
  }

  protected fields(it: ParsedItem): Key[] {
    const out: Key[] = [];
    if (it.a.answer) out.push('field.answer');
    if (it.a.accepted) out.push('field.accepted');
    if (it.a.comment) out.push('field.comment');
    if (it.a.sources.length) out.push('field.sources');
    return out;
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
const hasHandout = (it: ParsedItem) => !!(it.q.handoutText || it.q.handoutImage);

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
