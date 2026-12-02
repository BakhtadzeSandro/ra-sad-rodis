import { readFileSync } from 'node:fs';
import mammoth from 'mammoth';
import { htmlToParas } from './docx';
import { existsSync } from 'node:fs';
import { ParsedPack, parsePack } from './parse-pack';

const FIXTURE = 'fixtures/sample-pack.docx';

// The fixture is a real pack its owner may still play: assert on structure only,
// never on (or print) question or answer text.
// The fixture is not committed (it holds real answers); these tests skip without it.
describe.skipIf(!existsSync(FIXTURE))('parsePack — fixtures/sample-pack.docx', () => {
  let pack: ParsedPack;
  const item = (n: number) => pack.items[n - 1];

  beforeAll(async () => {
    const buffer = readFileSync(FIXTURE);
    const { value } = await mammoth.convertToHtml({ buffer });
    pack = parsePack(htmlToParas(value));
  });

  it('finds 48 questions numbered 1..48', () => {
    expect(pack.items.length).toBe(48);
    expect(pack.items.every((it, i) => it.q.n === i + 1)).toBe(true);
  });

  it('reads the header', () => {
    expect(pack.title.length > 0).toBe(true);
    expect((pack.subtitle ?? '').length > 0).toBe(true);
    expect((pack.authors ?? '').length > 0).toBe(true);
  });

  it('has no warnings and every question has an answer and sources', () => {
    expect(pack.items.filter((it) => it.warnings.length).map((it) => it.q.n)).toEqual([]);
    expect(pack.items.filter((it) => !it.a.answer).map((it) => it.q.n)).toEqual([]);
    expect(pack.items.filter((it) => !it.a.sources.length).map((it) => it.q.n)).toEqual([]);
  });

  it('keeps labels out of the values', () => {
    const leaked = pack.items.filter((it) =>
      [it.q.text, it.a.answer, it.a.comment ?? '', ...it.a.sources].some((s) =>
        /(^|\n)(პასუხი|კომენტარი|წყარო|ჩათვლა)\s*:/.test(s),
      ),
    );
    expect(leaked.map((it) => it.q.n)).toEqual([]);
  });

  it('puts images on the right side of the answer', () => {
    const withHandout = pack.items.filter((it) => it.q.handoutImage).map((it) => it.q.n);
    const withAnswer = pack.items.filter((it) => it.a.answerImage).map((it) => it.q.n);
    expect(withHandout).toEqual([9]);
    expect(withAnswer).toEqual([24]);
  });

  it('finds text handouts, including bracketed labels and handout-only bodies', () => {
    const n = pack.items.filter((it) => it.q.handoutText).map((it) => it.q.n);
    expect(n).toEqual([5, 15, 19, 27, 36]);
    expect(item(36).q.text).toBe('');
    expect(pack.items.some((it) => /^\[|\]$/.test(it.q.handoutText ?? ''))).toBe(false);
  });

  it('hides reader notes', () => {
    const n = pack.items.filter((it) => it.q.readerNote).map((it) => it.q.n);
    expect(n).toEqual([13, 17, 36]);
  });

  it('reads accepted answers', () => {
    const n = pack.items.filter((it) => it.a.accepted).map((it) => it.q.n);
    expect(n).toEqual([15, 32, 43, 45]);
  });

  it('does not split a question on numbered sources', () => {
    expect(item(26).a.sources.length).toBe(2);
    expect(item(34).a.sources.length).toBe(2);
    expect(pack.items.some((it) => it.a.sources.some((s) => /^\d+\.\s/.test(s)))).toBe(false);
  });

  it('keeps line breaks in multi-line questions', () => {
    expect(item(3).q.text.split('\n').length).toBe(4);
    expect(item(40).q.text.split('\n').length).toBe(4);
  });

  it('notes which questions have no comment', () => {
    const n = pack.items.filter((it) => !it.a.comment).map((it) => it.q.n);
    expect(n).toEqual([15, 28, 37]);
  });
});

describe('parsePack — rules', () => {
  const p = (...lines: string[]) => lines.map((text) => ({ text, images: [] }));

  it('warns about a missing answer and a numbering gap', () => {
    const pack = parsePack(p('T', '1.', 'q', 'კომენტარი: c', '3.', 'q', 'პასუხი: a'));
    expect(pack.items.map((it) => it.warnings)).toEqual([['noAnswer'], ['gap']]);
  });

  it('accepts "N. text" on one line but not inside sources', () => {
    const pack = parsePack(p('T', '1. q one', 'პასუხი: a', 'წყარო:', '1. s', '2. s', '2. q two', 'პასუხი: b'));
    expect(pack.items.length).toBe(1);
    expect(pack.items[0].a.sources.length).toBe(3);
  });

  it('starts the next question on a bare number even after sources', () => {
    const pack = parsePack(p('T', '1. q one', 'პასუხი: a', 'წყარო: s', '2.', 'q two', 'პასუხი: b'));
    expect(pack.items.length).toBe(2);
  });
});
