/** Pure parser: Word paragraphs (in order) -> questions and answers, kept separate. */

export interface Para {
  text: string;
  images: string[];
}

export interface ParsedQuestion {
  n: number;
  text: string;
  handoutText?: string;
  handoutImage?: string;
  readerNote?: string;
  /**
   * A duplet / triplet: several short questions read one after another, each with its own share
   * of the time. `text` still holds everything; this is the same text split up.
   */
  blitz?: Blitz;
}

export interface Blitz {
  /** What comes before the first part ("ტრიპლეტი. …"). */
  intro: string;
  /** The parts, each still starting with its own "ა." / "1." marker. */
  parts: string[];
}

const BLITZ_RE = /^(დუპლეტ|ტრიპლეტ|ბლიც|duplet|triplet|blitz)/i;
const PART_MARKERS = ['აბგდ', 'abcd', '1234'];

/** Splits a duplet / triplet into its parts; null for an ordinary question. */
export function splitBlitz(text: string): Blitz | null {
  const lines = text.split('\n');
  if (!BLITZ_RE.test(lines[0].trim())) return null;
  const marker = (line: string) => /^(\S)[.)]\s/.exec(line.trim())?.[1].toLowerCase();
  const first = lines.map(marker).find((m) => m && PART_MARKERS.some((set) => set[0] === m));
  const series = PART_MARKERS.find((set) => set[0] === first);
  if (!series) return null;

  const intro: string[] = [];
  const parts: string[] = [];
  for (const line of lines) {
    // only the next marker in the series starts a part; anything else continues what came before
    if (marker(line) === series[parts.length]) parts.push(line.trim());
    else if (parts.length) parts[parts.length - 1] += '\n' + line;
    else intro.push(line);
  }
  return parts.length >= 2 ? { intro: intro.join('\n').trim(), parts } : null;
}

export interface ParsedAnswer {
  answer: string;
  accepted?: string;
  comment?: string;
  sources: string[];
  author?: string;
  answerImage?: string;
}

export type Warning = 'noAnswer' | 'gap' | 'empty' | 'bigImage' | 'badImage';

export interface ParsedItem {
  q: ParsedQuestion;
  a: ParsedAnswer;
  warnings: Warning[];
}

export interface ParsedPack {
  title: string;
  subtitle?: string;
  authors?: string;
  items: ParsedItem[];
}

type Field = 'answer' | 'accepted' | 'comment' | 'sources' | 'author';

const FIELD_RE = /^(პასუხი|ჩათვლა|კომენტარი|წყაროები|წყარო|კითხვის ავტორი|ავტორები|ავტორი)\s*:\s*/;
const FIELD_OF: Record<string, Field> = {
  პასუხი: 'answer',
  ჩათვლა: 'accepted',
  კომენტარი: 'comment',
  წყაროები: 'sources',
  წყარო: 'sources',
  'კითხვის ავტორი': 'author',
  ავტორები: 'author',
  ავტორი: 'author',
};
const HANDOUT_RE = /^(\[)?\s*დასარიგებელი მასალა\s*:?\s*/;
/** A bracket closes at `]`, with or without a full stop after it. */
const BRACKET_END = /\]\.?$/;
const AUTHORS_RE = /^ავტორ(ებ)?ი\s*:\s*/;

interface Builder {
  n: number;
  gap: boolean;
  text: string[];
  handout: string[];
  note: string[];
  handoutImage?: string;
  answerImage?: string;
  field: Field | null;
  fields: Record<Field, string[]>;
  bracket: { kind: 'handout' | 'note'; lines: string[] } | null;
  expectHandout: boolean;
}

const clean = (s: string) =>
  s
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .trim();

function newBuilder(n: number, gap: boolean): Builder {
  return {
    n,
    gap,
    text: [],
    handout: [],
    note: [],
    field: null,
    fields: { answer: [], accepted: [], comment: [], sources: [], author: [] },
    bracket: null,
    expectHandout: false,
  };
}

function questionStart(text: string, last: number, cur: Builder | null) {
  const m = /^(\d+)\.\s*([\s\S]*)$/.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  const rest = m[2].trim();
  const inSources = cur?.field === 'sources';
  if (!rest) {
    if (n === last + 1) return { n, rest };
    // a bare later number after the previous question's fields = a gap in numbering
    if (cur?.field && !inSources && n > last && n <= last + 10) return { n, rest };
    return null;
  }
  // "N. text" on one line — sources are sometimes numbered the same way
  return n === last + 1 && !inSources ? { n, rest } : null;
}

function closeBracket(b: Builder) {
  const { kind, lines } = b.bracket!;
  b.bracket = null;
  const inner = lines.join('\n').replace(/^\[/, '').replace(BRACKET_END, '').trim();
  if (inner) (kind === 'handout' ? b.handout : b.note).push(inner);
}

function openBracket(b: Builder, kind: 'handout' | 'note', first: string) {
  b.bracket = { kind, lines: first ? [first] : [] };
  if (BRACKET_END.test(first)) closeBracket(b);
}

function feedBody(b: Builder, text: string) {
  if (b.bracket) {
    b.bracket.lines.push(text);
    if (BRACKET_END.test(text)) closeBracket(b);
    return;
  }
  if (text.startsWith('მითითება წამკითხველ')) {
    b.note.push(text);
    return;
  }
  const h = HANDOUT_RE.exec(text);
  if (h) {
    const rest = text.slice(h[0].length);
    if (h[1]) openBracket(b, 'handout', rest);
    else if (rest.startsWith('[')) openBracket(b, 'handout', rest);
    else if (rest) b.handout.push(rest);
    else b.expectHandout = true;
    return;
  }
  if (text.startsWith('[')) {
    const kind = b.expectHandout
      ? 'handout'
      : text.startsWith('[გაფრთხილება') || BRACKET_END.test(text)
        ? 'note'
        : null;
    if (kind) {
      b.expectHandout = false;
      openBracket(b, kind, text);
      return;
    }
  }
  b.expectHandout = false;
  b.text.push(text);
}

function feed(b: Builder, text: string, images: string[]) {
  if (text) {
    let f = FIELD_RE.exec(text);
    // "პასუხი:" always ends the question, even inside a handout bracket that was never closed —
    // otherwise the answer would be published as part of the handout.
    if (b.bracket) {
      if (f && FIELD_OF[f[1]] === 'answer') closeBracket(b);
      else f = null;
    }
    if (f) {
      b.field = FIELD_OF[f[1]];
      const rest = text.slice(f[0].length).trim();
      if (rest) b.fields[b.field].push(rest);
    } else if (b.field) {
      b.fields[b.field].push(text);
    } else {
      feedBody(b, text);
    }
  }
  // Images come after the text of their paragraph has been read: a picture in the same paragraph
  // as "პასუხი: …" belongs to the answer, not to the question.
  for (const img of images) {
    if (b.field) b.answerImage ??= img;
    else {
      b.handoutImage ??= img;
      b.expectHandout = false;
    }
  }
}

function finish(b: Builder): ParsedItem {
  if (b.bracket) closeBracket(b);
  const join = (f: Field) => b.fields[f].join('\n').trim() || undefined;
  const q: ParsedQuestion = { n: b.n, text: b.text.join('\n') };
  if (b.handout.length) q.handoutText = b.handout.join('\n');
  if (b.handoutImage) q.handoutImage = b.handoutImage;
  if (b.note.length) q.readerNote = b.note.join('\n');
  const blitz = splitBlitz(q.text);
  if (blitz) q.blitz = blitz;

  const a: ParsedAnswer = {
    answer: join('answer') ?? '',
    sources: b.fields.sources
      .flatMap((s) => s.split('\n'))
      .map((s) => s.replace(/^\d+\.\s*/, '').trim())
      .filter(Boolean),
  };
  const accepted = join('accepted');
  const comment = join('comment');
  const author = join('author');
  if (accepted) a.accepted = accepted;
  if (comment) a.comment = comment;
  if (author) a.author = author;
  if (b.answerImage) a.answerImage = b.answerImage;

  const warnings: Warning[] = [];
  if (!a.answer) warnings.push('noAnswer');
  if (b.gap) warnings.push('gap');
  if (!q.text && !q.handoutText && !q.handoutImage) warnings.push('empty');
  return { q, a, warnings };
}

export function parsePack(paras: Para[]): ParsedPack {
  const items: ParsedItem[] = [];
  const header: string[] = [];
  let cur: Builder | null = null;
  let last = 0;

  for (const p of paras) {
    // A soft line break (Shift+Enter) is treated like a new paragraph, so a field label that
    // follows one is still recognised.
    const lines = clean(p.text).split('\n').filter(Boolean);
    if (!lines.length) lines.push('');
    lines.forEach((text, i) => {
      const images = i === lines.length - 1 ? p.images : [];
      const start = questionStart(text, last, cur);
      if (start) {
        if (cur) items.push(finish(cur));
        cur = newBuilder(start.n, start.n !== last + 1);
        last = start.n;
        feed(cur, start.rest, images);
      } else if (cur) {
        feed(cur, text, images);
      } else if (text) {
        header.push(text);
      }
    });
  }
  if (cur) items.push(finish(cur));

  const pack: ParsedPack = { title: header[0] ?? '', items };
  if (header[1] && !AUTHORS_RE.test(header[1])) pack.subtitle = header[1];
  const ai = header.findIndex((l) => AUTHORS_RE.test(l));
  if (ai >= 0) {
    let authors = header[ai].replace(AUTHORS_RE, '');
    // the list may wrap onto the next line
    if (/(,|\sდა)$/.test(authors) && header[ai + 1]) authors += ' ' + header[ai + 1];
    if (authors) pack.authors = authors;
  }
  return pack;
}
