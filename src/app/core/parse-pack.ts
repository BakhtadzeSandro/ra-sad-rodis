/** Pure parser: Word paragraphs (in order) -> questions and answers, kept separate. */

export interface Para {
  text: string;
  images: string[];
  /**
   * Set when Word numbers this paragraph itself (the number is not part of the text):
   * how many paragraphs its list has.
   */
  numbered?: number;
}

/** docx.ts puts the address of a linked word right after it, between these two characters. */
export const LINK_OPEN = '';
export const LINK_CLOSE = '';
const LINK_RE = /([^]*)/g;

export interface ParsedQuestion {
  /** Position in the pack: 1, 2, 3… whatever the file calls it. */
  n: number;
  /** The number written in the file, when it is not the position (a gap, a second tour, a "0."). */
  fileN?: number;
  text: string;
  handoutText?: string;
  handoutImage?: string;
  /** Every picture of the question when there are several; docx.ts joins them into `handoutImage`. */
  handoutImages?: string[];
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

const BLITZ_RE = /^(დუპლეტ|ტრიპლეტ|ბლიც|duplet|triplet|blitz|дуплет|триплет|блиц)/i;
const PART_MARKERS = ['აბგდევზთ', 'abcdefgh', '12345678', 'абвгдежз'];
const partMarker = (line: string) => /^(\S)[.)]\s/.exec(line.trim())?.[1].toLowerCase();

/** Splits a duplet / triplet into its parts; null for an ordinary question. */
export function splitBlitz(text: string): Blitz | null {
  const lines = text.split('\n');
  if (!BLITZ_RE.test(lines[0].trim())) return null;
  const first = lines.map(partMarker).find((m) => m && PART_MARKERS.some((set) => set[0] === m));
  const series = PART_MARKERS.find((set) => set[0] === first);
  if (!series) return null;

  const intro: string[] = [];
  const parts: string[] = [];
  for (const line of lines) {
    // only the next marker in the series starts a part; anything else continues what came before
    if (partMarker(line) === series[parts.length]) parts.push(line.trim());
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
  /** Every picture of the answer when there are several; docx.ts joins them into `answerImage`. */
  answerImages?: string[];
}

export type Warning =
  | 'noAnswer'
  | 'answerInText'
  | 'twoAnswers'
  | 'gap'
  | 'order'
  | 'empty'
  | 'manyImages'
  | 'bigImage'
  | 'badImage';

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

// ── Labels ───────────────────────────────────────────────────

type Field = 'answer' | 'accepted' | 'comment' | 'sources' | 'author';

const LABEL_WORDS: [Field, string][] = [
  ['answer', 'პასუხები|პასუხი|answers?|ответы?'],
  ['accepted', 'ჩათვლა|accepted|зач[её]т'],
  ['comment', 'კომენტარები|კომენტარი|comments?|комментари[йи]'],
  ['sources', 'წყაროები|წყარო|sources?|источники?'],
  ['author', 'კითხვის ავტორები|კითხვის ავტორი|ავტორები|ავტორი|authors?|авторы?'],
];
/**
 * "პასუხი: …", and the ways people really type it: after a dash or bullet, with a part number
 * ("პასუხი 2:"), with a dash or a full stop in place of the colon, or alone on its line.
 */
const LABEL_RE = new RegExp(
  `^(?:[-–—•*·]\\s*)?(?:${LABEL_WORDS.map(([, w]) => `(${w})`).join('|')})` +
    `(?:\\s*[№#]?\\s*(\\d))?\\s*(?:(:)|[-–—]\\s|\\.(?=\\s|$)|$)\\s*`,
  'i',
);

interface Label {
  field: Field;
  /** Written with a colon. Other spellings count only where a label is expected. */
  strict: boolean;
  /** "პასუხი 2:" — the part of a duplet / triplet this answer belongs to. */
  part?: string;
  length: number;
}

function labelOf(text: string): Label | null {
  const m = LABEL_RE.exec(text);
  if (!m) return null;
  const field = LABEL_WORDS[m.slice(1, 6).findIndex(Boolean)][0];
  return { field, strict: !!m[7], part: m[6], length: m[0].length };
}

const HANDOUT_RE =
  /^(\[)?\s*(?:(?:დასარიგებელი\s+(?:მასალა|ტექსტი|სურათი)|раздаточный\s+материал)\s*:?|(?:დასარიგებელი|დარიგება|რაზდატკა|handout|раздатка)\s*(?::|$))\s*/i;
/** A bracket closes at `]`, with or without a full stop after it. */
const BRACKET_END = /\]\.?$/;
const NOTE_START = '[გაფრთხილება';
const READER_NOTE = 'მითითება წამკითხველ';
const AUTHORS_RE = /^ავტორ(ებ)?ი\s*:\s*/;
const DATE_ONLY = /^\d{1,2}\s*[./-]\s*\d{1,2}\s*[./-]\s*\d{2,4}\s*(წ\.?|წელი)?\.?$/;
/** "II ტური", "ტური 2", a row of asterisks: section breaks between questions, not part of either. */
const BREAK_RE =
  /^(?:(?:[ivx]+|\d{1,2}|მე-?\d{1,2}|პირველი|მეორე|მესამე|მეოთხე|მეხუთე|მეექვსე)[\s.\-–—]*)?(?:ტური|რაუნდი|tour|round|тур|раунд)(?:[\s.\-–—#№]*(?:[ivx]+|\d{1,2}))?[\s.:]*$|^[\s*\-_=~•·.–—]{3,}$/i;

const clean = (s: string) =>
  s
    .replace(/[​-‍⁠﻿­]/g, '')
    .replace(/ /g, ' ')
    .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0))
    .replace(/：/g, ':')
    .replace(/．/g, '.')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .trim();

// ── Lines ────────────────────────────────────────────────────

interface Line {
  text: string;
  images: string[];
  /** Addresses behind linked words on this line. */
  links: string[];
  label: Label | null;
  /** Inside a handout or reader note whose bracket is still open. */
  inBracket: boolean;
  /** First line of a paragraph that Word numbers itself; the value is the size of its list. */
  numbered: number;
  /** A section break right before the next question: dropped. */
  skip?: boolean;
}

function toLines(paras: Para[]): Line[] {
  const lines: Line[] = [];
  for (const p of paras) {
    // A soft line break (Shift+Enter) is treated like a new paragraph, so a field label that
    // follows one is still recognised.
    const parts = p.text.split('\n').map((raw) => {
      const links = Array.from(raw.matchAll(LINK_RE), (m) => m[1]);
      return { text: clean(raw.replace(LINK_RE, '')), links };
    });
    const kept = parts.filter((part) => part.text);
    if (!kept.length) kept.push({ text: '', links: [] });
    kept.forEach((part, i) =>
      lines.push({
        ...part,
        images: i === kept.length - 1 ? p.images : [],
        label: labelOf(part.text),
        inBracket: false,
        numbered: i === 0 ? (p.numbered ?? 0) : 0,
      }),
    );
  }

  // which lines sit inside a handout / reader-note bracket that has not been closed yet
  let open = false;
  let expectHandout = false;
  for (const line of lines) {
    const { text } = line;
    if (!text) continue;
    if (open) {
      if (line.label?.field === 'answer') open = false;
      else {
        line.inBracket = true;
        if (BRACKET_END.test(text)) open = false;
        continue;
      }
    }
    const h = HANDOUT_RE.exec(text);
    const rest = h ? text.slice(h[0].length) : text;
    const opens = h
      ? !!h[1] || rest.startsWith('[')
      : text.startsWith('[') && (expectHandout || text.startsWith(NOTE_START));
    if (opens && !BRACKET_END.test(text)) open = true;
    expectHandout = !!h && !h[1] && !rest;
  }
  return lines;
}

// ── Which numbers start a question ───────────────────────────

/** A line that may be the start of a question. */
interface Candidate {
  line: number;
  /** The number in the file; 0 when Word numbers the paragraph itself. */
  n: number;
  /** What follows the number on the same line. */
  rest: string;
  /** A number on a line of its own, or "კითხვა 5": hardly ever anything but a question. */
  strong: boolean;
  /** Looks like an item of a numbered list in a comment or the sources. */
  listy: boolean;
  /** The question that would start here is a duplet / triplet. */
  blitz: boolean;
  /** Comes right under a label with nothing after it ("პასუხი:"), where the value is expected. */
  afterLabel?: boolean;
}

const NUM_RE = /^(?:[№#]\s*)?(\d{1,3})\s*[.)](?!\d)\s*(.*)$/;
const WORD_NUM_RE =
  /^(?:კითხვა|შეკითხვა|question|вопрос)(?:\s*[№#]\s*|\s+)(\d{1,3})\s*(?:[.:)]\s*(.*)|$)/i;
const BARE_NUM_RE = /^(\d{1,3})$/;

const COST = {
  /** Two answers under one number: the second would be shown a question too early. */
  merged: 20,
  noAnswer: 2,
  /** Leaving a number that stands on its own line out of the count. */
  skippedStrong: 8,
  /** Leaving out "N. text" where N is exactly the next number. */
  skippedNext: 4,
  inline: 1,
  listy: 2,
  /** "N. text" in a file that otherwise puts numbers on their own lines. */
  mixedStyle: 3,
  inBracket: 3,
  /** Starting at a number while leaving out the very same number on the line above it. */
  shadowed: 1,
  /** A number right under an empty "პასუხი:" is, more often than not, the answer itself. */
  afterLabel: 3,
} as const;

/** `answered`: the question before it has its answer. */
function numberCost(prev: number, n: number, answered: boolean): number {
  const step = n - prev;
  if (step === 1) return 0;
  if (step > 1) return step <= 10 ? 3 : 8;
  // going back or repeating a number happens between whole questions (a new tour, a slip of the
  // hand) — hardly ever right after a number that has not had its answer yet
  const early = answered ? 0 : 4;
  if (step === 0) return 4 + early;
  return (n <= 1 ? 3 : 5) + early; // a new tour starting again from 1 is the likelier way back
}

function typedCandidates(lines: Line[]): Candidate[] {
  const out: Candidate[] = [];
  let emptyLabel = false; // the previous line was a label with nothing after it
  lines.forEach((line, i) => {
    const { text } = line;
    if (!text) return;
    const afterEmptyLabel = emptyLabel;
    emptyLabel = !!line.label && text.length <= line.label.length;
    if (line.label) return;
    const word = WORD_NUM_RE.exec(text);
    const num = word ?? NUM_RE.exec(text);
    // a number with no full stop is a question only on a line of its own, and never right after
    // "პასუხი:" — there it is the answer
    const bare = num ? null : afterEmptyLabel ? null : BARE_NUM_RE.exec(text);
    const m = num ?? bare;
    if (!m) return;
    const rest = (m[2] ?? '').trim();
    const strong = !!word || !rest;
    if (line.inBracket && !strong) return;
    out.push({
      line: i,
      n: Number(m[1]),
      rest,
      strong,
      listy: false,
      blitz: false,
      afterLabel: afterEmptyLabel,
    });
  });
  return out;
}

/** Paragraphs numbered by Word itself: the number is not in the text, so they count 1, 2, 3… */
function numberedCandidates(lines: Line[]): Candidate[] {
  const out: Candidate[] = [];
  lines.forEach((line, i) => {
    if (!line.numbered || line.label || line.inBracket) return;
    out.push({
      line: i,
      n: 0,
      rest: line.text,
      strong: !line.text,
      listy: line.numbered > 1,
      blitz: false,
    });
  });
  return out;
}

/**
 * Picks the lines that start a question. Every way of reading the numbers is scored by how odd
 * the pack would look — two answers under one number, a question with no answer, a skipped or
 * repeated number, a numbered list read as questions — and the least odd reading wins.
 */
function pickStarts(lines: Line[], cands: Candidate[], auto: boolean) {
  const total = lines.length;
  const answersBefore = [0];
  const labelsBefore = [0];
  for (const line of lines) {
    answersBefore.push(answersBefore.at(-1)! + (line.label?.field === 'answer' ? 1 : 0));
    labelsBefore.push(labelsBefore.at(-1)! + (line.label ? 1 : 0));
  }
  const answers = (from: number, to: number) => answersBefore[to] - answersBefore[from];
  const hasAnswers = answersBefore[total] > 0;

  for (const [k, c] of cands.entries()) {
    // "ტრიპლეტი" opens the question text, possibly after a handout
    const end = Math.min(total, cands[k + 1]?.line ?? total, c.line + 8);
    c.blitz = BLITZ_RE.test(c.rest);
    for (let i = c.line + 1; i < end && !c.blitz && !lines[i].label; i++)
      c.blitz = BLITZ_RE.test(lines[i].text);
  }

  // "1. … 2. … 3. …" after a label is a numbered list (sources, usually), not three questions
  if (!auto && hasAnswers) {
    for (let s = 1; s < cands.length; s++) {
      if (cands[s].strong || cands[s].n !== 1) continue;
      let e = s;
      while (
        e + 1 < cands.length &&
        !cands[e + 1].strong &&
        cands[e + 1].n === cands[e].n + 1 &&
        !answers(cands[e].line, cands[e + 1].line)
      )
        e++;
      const labelled = labelsBefore[cands[s].line] - labelsBefore[cands[s - 1].line] > 0;
      if (e > s && labelled) for (let i = s; i <= e; i++) cands[i].listy = true;
      s = e;
    }
  }

  const strongBefore = [0];
  const plainBefore = [0];
  for (const c of cands) {
    strongBefore.push(strongBefore.at(-1)! + (c.strong ? 1 : 0));
    plainBefore.push(plainBefore.at(-1)! + (c.listy ? 0 : 1));
  }
  /** The first "N. text" after candidate j that carries the very next number. */
  const next = cands.map((c, j) =>
    auto
      ? -1
      : cands.findIndex(
          (x, k) => k > j && !x.strong && !x.listy && x.n === c.n + 1 && x.line > c.line,
        ),
  );

  const answerCost = (count: number, blitz: boolean) =>
    count === 0 ? (hasAnswers ? COST.noAnswer : 0) : blitz ? 0 : (count - 1) * COST.merged;
  /** Cost of leaving out every candidate strictly between j and k (j = -1: from the top). */
  const skipCost = (j: number, k: number) => {
    if (auto) return plainBefore[k] - plainBefore[j + 1];
    const strong = (strongBefore[k] - strongBefore[j + 1]) * COST.skippedStrong;
    return strong + (j >= 0 && next[j] !== -1 && next[j] < k ? COST.skippedNext : 0);
  };
  /** "5." and under it "კითხვა 5": the question starts at the first of the two. */
  const shadowCost = (j: number, k: number) => {
    const above = cands[k - 1];
    if (auto || k - 1 <= j || !above.strong || above.n !== cands[k].n) return 0;
    return answers(above.line, cands[k].line) ? 0 : COST.shadowed;
  };
  const ownCost = (c: Candidate, prev: Candidate | null) => {
    if (auto) return c.listy ? COST.listy : 0;
    let cost =
      (lines[c.line].inBracket ? COST.inBracket : 0) + (c.afterLabel ? COST.afterLabel : 0);
    if (!c.strong)
      cost += COST.inline + (c.listy ? COST.listy : 0) + (prev?.strong ? COST.mixedStyle : 0);
    return cost;
  };

  const best: number[] = [];
  const from: number[] = [];
  /** How many questions the best reading up to this candidate has. */
  const count: number[] = [];
  cands.forEach((c, k) => {
    // as the first question: nothing above it may hold an answer
    best[k] =
      answers(0, c.line) * COST.merged +
      skipCost(-1, k) +
      shadowCost(-1, k) +
      (auto || c.n <= 1 ? 0 : 2) +
      ownCost(c, null);
    from[k] = -1;
    count[k] = 1;
    for (let j = 0; j < k; j++) {
      const p = cands[j];
      const between = answers(p.line, c.line);
      const cost =
        best[j] +
        answerCost(between, p.blitz) +
        (auto ? 0 : numberCost(p.n, c.n, between > 0)) +
        ownCost(c, p) +
        skipCost(j, k) +
        shadowCost(j, k);
      // on a tie, the reading with more questions: it never hides one question inside another.
      // With as many questions either way, the one that starts them earlier: a line that looks
      // like a number is likelier inside a question than above it.
      if (cost < best[k] || (cost === best[k] && count[j] + 1 > count[k])) {
        best[k] = cost;
        from[k] = j;
        count[k] = count[j] + 1;
      }
    }
  });

  let end = -1;
  let cost = Infinity;
  cands.forEach((c, k) => {
    const whole = best[k] + answerCost(answers(c.line, total), c.blitz) + skipCost(k, cands.length);
    if (whole < cost || (whole === cost && count[k] > count[end])) {
      cost = whole;
      end = k;
    }
  });
  const starts: Candidate[] = [];
  for (let k = end; k >= 0; k = from[k]) starts.unshift(cands[k]);
  return { starts, cost };
}

// ── One question ─────────────────────────────────────────────

type Tail = Exclude<Field, 'answer'>;

interface Builder {
  text: string[];
  handout: string[];
  note: string[];
  handoutImages: string[];
  answerImages: string[];
  field: Field | null;
  /** One entry per "პასუხი:" label. */
  answers: { mark: string | null; lines: string[] }[];
  fields: Record<Tail, string[]>;
  bracket: { kind: 'handout' | 'note'; lines: string[] } | null;
  expectHandout: boolean;
  /** Duplet / triplet: its marker series ("აბგ…") and how many parts have been read. */
  blitz: boolean;
  series?: string;
  parts: number;
  /** "ავტორები:" alone on its line: the names follow, one per line, up to the next empty line. */
  authorList: boolean;
  /** The author's name is complete: what follows on later lines is not part of it. */
  authorDone: boolean;
}

function newBuilder(): Builder {
  return {
    text: [],
    handout: [],
    note: [],
    handoutImages: [],
    answerImages: [],
    field: null,
    answers: [],
    fields: { accepted: [], comment: [], sources: [], author: [] },
    bracket: null,
    expectHandout: false,
    blitz: false,
    parts: 0,
    authorList: false,
    authorDone: false,
  };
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
  if (text.startsWith(READER_NOTE)) {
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
      : text.startsWith(NOTE_START) || BRACKET_END.test(text)
        ? 'note'
        : null;
    if (kind) {
      b.expectHandout = false;
      openBracket(b, kind, text);
      return;
    }
  }
  b.expectHandout = false;
  if (!b.text.length) b.blitz = BLITZ_RE.test(text);
  if (b.blitz) {
    const mark = partMarker(text);
    b.series ??= PART_MARKERS.find((set) => set[0] === mark);
    if (b.series && mark === b.series[b.parts]) b.parts++;
  }
  b.text.push(text);
}

function feedField(b: Builder, text: string, links: string[]) {
  if (b.field === 'answer') {
    b.answers.at(-1)!.lines.push(text);
    return;
  }
  const field = b.field as Tail;
  if (field === 'author') {
    // a name may wrap onto the next line; anything else down here is a stray line between questions
    if (b.authorDone) return;
    if (!b.authorList) b.authorDone = !/(,|\sდა|\sand|\sи)$/.test(text);
  }
  b.fields[field].push(text);
  if (field === 'sources') b.fields.sources.push(...links.filter((url) => !text.includes(url)));
}

function feed(b: Builder, line: Line) {
  const { text } = line;
  // an empty line ends a list of authors
  if (!text && !line.images.length && b.fields.author.length) b.authorDone = true;
  if (text) {
    const mark = partMarker(text);
    let label = line.label;
    // without a colon a word like "წყარო" is a label only once the answer part has begun
    if (label && !label.strict && label.field !== 'answer' && !b.field) label = null;
    // "პასუხი:" always ends the question, even inside a handout bracket that was never closed —
    // otherwise the answer would be published as part of the handout.
    if (b.bracket) {
      if (label?.field === 'answer') closeBracket(b);
      else label = null;
    }
    const rest = label ? text.slice(label.length).trim() : text;
    if (label) {
      b.field = label.field;
      if (label.field === 'answer') {
        const part = label.part ?? (b.series && b.parts ? b.series[b.parts - 1] : null);
        b.answers.push({ mark: part, lines: [] });
      } else if (label.field === 'author') {
        b.authorList = !rest;
        b.authorDone = false;
      }
      if (rest) feedField(b, rest, line.links);
    } else if (
      (b.field === 'answer' || b.field === 'accepted' || b.field === 'comment') &&
      b.series &&
      mark &&
      mark === b.series[b.parts] &&
      b.answers.length === b.parts
    ) {
      // a duplet / triplet with the answer after each part: the next part is question text again
      b.field = null;
      feedBody(b, text);
    } else if (b.field) {
      feedField(b, text, line.links);
    } else {
      feedBody(b, text);
    }
  }
  // Images come after the text of their paragraph has been read: a picture in the same paragraph
  // as "პასუხი: …" belongs to the answer, not to the question.
  for (const img of line.images) {
    if (b.field) b.answerImages.push(img);
    else {
      b.handoutImages.push(img);
      b.expectHandout = false;
    }
  }
}

/** "…question text. პასუხი: X" on one line, with no answer anywhere else. */
const INLINE_ANSWER_RE = /(?:^|\s)(?:პასუხი|answer|ответ)\s*:\s*/gi;

function finish(b: Builder): ParsedItem {
  if (b.bracket) closeBracket(b);
  const join = (f: Tail) => b.fields[f].join('\n').trim() || undefined;
  const q: ParsedQuestion = { n: 0, text: b.text.join('\n') };
  if (b.handout.length) q.handoutText = b.handout.join('\n');
  if (b.handoutImages.length) q.handoutImage = b.handoutImages[0];
  if (b.handoutImages.length > 1) q.handoutImages = b.handoutImages;
  if (b.note.length) q.readerNote = b.note.join('\n');

  const warnings: Warning[] = [];
  const given = b.answers.filter((g) => g.lines.length);
  let answer = given.map((g) => g.lines.join('\n')).join('\n');
  if (given.length > 1) {
    // an answer after each part of a duplet / triplet: keep them apart by the part's own marker
    const marks = given.map((g) => g.mark);
    if (marks.every(Boolean) && new Set(marks).size === marks.length) {
      answer = given
        .map((g) => {
          const body = g.lines.join('\n');
          return new RegExp(`^${g.mark}[.)]\\s`, 'i').test(body) ? body : `${g.mark}. ${body}`;
        })
        .join('\n');
    } else {
      warnings.push('twoAnswers');
    }
  }
  if (!answer && q.text) {
    const found = [...q.text.matchAll(INLINE_ANSWER_RE)].at(-1);
    const after = found ? q.text.slice(found.index + found[0].length).trim() : '';
    if (found && after) {
      q.text = q.text.slice(0, found.index).trim();
      answer = after;
      warnings.push('answerInText');
    }
  }
  const blitz = splitBlitz(q.text);
  if (blitz) q.blitz = blitz;

  const a: ParsedAnswer = {
    answer: answer.trim(),
    sources: b.fields.sources
      .flatMap((s) => s.split('\n'))
      .map((s) => s.replace(/^\d+[.)]\s*/, '').trim())
      .filter(Boolean),
  };
  const accepted = join('accepted');
  const comment = join('comment');
  const author = join('author');
  if (accepted) a.accepted = accepted;
  if (comment) a.comment = comment;
  if (author) a.author = author;
  if (b.answerImages.length) a.answerImage = b.answerImages[0];
  if (b.answerImages.length > 1) a.answerImages = b.answerImages;

  if (!a.answer) warnings.unshift('noAnswer');
  if (!q.text && !q.handoutText && !q.handoutImage) warnings.push('empty');
  if (q.handoutImages || a.answerImages) warnings.push('manyImages');
  return { q, a, warnings };
}

// ── The whole pack ───────────────────────────────────────────

export function parsePack(paras: Para[]): ParsedPack {
  const lines = toLines(paras);

  const typed = pickStarts(lines, typedCandidates(lines), false);
  const numbered = pickStarts(lines, numberedCandidates(lines), true);
  const auto = numbered.starts.length > 0 && (!typed.starts.length || numbered.cost < typed.cost);
  const { starts } = auto ? numbered : typed;

  // tour headings and rows of asterisks just above a question number belong to neither question
  for (const start of starts.slice(1)) {
    for (let i = start.line - 1; i >= 0; i--) {
      const line = lines[i];
      if (line.images.length || (line.text && !BREAK_RE.test(line.text))) break;
      if (line.text.length > 40) break;
      line.skip = true;
    }
  }

  const items = starts.map((start, k) => {
    const b = newBuilder();
    const end = starts[k + 1]?.line ?? lines.length;
    feed(b, { ...lines[start.line], text: start.rest, label: labelOf(start.rest) });
    for (let i = start.line + 1; i < end; i++) if (!lines[i].skip) feed(b, lines[i]);
    const item = finish(b);
    item.q.n = k + 1;
    if (!auto) {
      if (start.n !== k + 1) item.q.fileN = start.n;
      const step = k ? start.n - starts[k - 1].n : 1;
      if (step > 1) item.warnings.push('gap');
      else if (step < 1 && start.n > 1) item.warnings.push('order');
    }
    return item;
  });

  const header = lines
    .slice(0, starts[0]?.line ?? lines.length)
    .map((l) => l.text)
    .filter(Boolean);
  // a date on the first line is not the pack's name
  const named = header.filter((l) => !DATE_ONLY.test(l));
  const titles = named.length ? named : header;
  const pack: ParsedPack = { title: titles[0] ?? '', items };
  if (titles[1] && !AUTHORS_RE.test(titles[1])) pack.subtitle = titles[1];
  const ai = header.findIndex((l) => AUTHORS_RE.test(l));
  if (ai >= 0) {
    let authors = header[ai].replace(AUTHORS_RE, '');
    // the list may wrap onto the next line
    if (/(,|\sდა)$/.test(authors) && header[ai + 1]) authors += ' ' + header[ai + 1];
    if (authors) pack.authors = authors;
  }
  return pack;
}
