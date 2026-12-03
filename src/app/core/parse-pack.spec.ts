import { readFileSync } from 'node:fs';
import mammoth from 'mammoth';
import { htmlToParas } from './docx';
import { existsSync } from 'node:fs';
import { LINK_CLOSE, LINK_OPEN, ParsedPack, parsePack, splitBlitz } from './parse-pack';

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

  it('accepts "N. text" on one line, and keeps numbered sources out of the count', () => {
    const pack = parsePack(
      p('T', '1. q one', 'პასუხი: a', 'წყარო:', '1. s', '2. s', '2. q two', 'პასუხი: b'),
    );
    expect(pack.items.map((it) => it.q.text)).toEqual(['q one', 'q two']);
    expect(pack.items[0].a.sources).toEqual(['s', 's']);
    expect(pack.items.map((it) => it.a.answer)).toEqual(['a', 'b']);
  });

  it('starts the next question on a bare number even after sources', () => {
    const pack = parsePack(p('T', '1. q one', 'პასუხი: a', 'წყარო: s', '2.', 'q two', 'პასუხი: b'));
    expect(pack.items.length).toBe(2);
  });
});

/** Each of these used to put a later answer on screen together with an earlier one. */
describe('parsePack — one answer per question, whatever the numbering', () => {
  const p = (...lines: string[]) => lines.map((text) => ({ text, images: [] as string[] }));
  const block = (n: string, tail = 'ავტორი: x') => [`${n} q${n}`, `პასუხი: a${n}`, tail];
  const answers = (pack: ParsedPack) => pack.items.map((it) => it.a.answer);
  const flat = (...groups: string[][]) => p('T', ...groups.flat());

  it('"N. text" numbering when every question ends with its source', () => {
    const pack = parsePack(
      flat(block('1.', 'წყარო: s'), block('2.', 'წყარო: s'), block('3.', 'წყარო: s')),
    );
    expect(answers(pack)).toEqual(['a1.', 'a2.', 'a3.']);
    expect(pack.items.every((it) => it.a.sources.length === 1)).toBe(true);
  });

  it('a skipped number', () => {
    const pack = parsePack(flat(block('1.'), block('2.'), block('4.'), block('5.')));
    expect(answers(pack)).toEqual(['a1.', 'a2.', 'a4.', 'a5.']);
    expect(pack.items.map((it) => it.warnings)).toEqual([[], [], ['gap'], []]);
    expect(pack.items.map((it) => it.q.n)).toEqual([1, 2, 3, 4]);
    expect(pack.items.map((it) => it.q.fileN)).toEqual([undefined, undefined, 4, 5]);
  });

  it('a repeated number', () => {
    const pack = parsePack(
      p('T', '1.', 'q', 'პასუხი: a', '2.', 'q', 'პასუხი: b', '2.', 'q', 'პასუხი: c'),
    );
    expect(answers(pack)).toEqual(['a', 'b', 'c']);
    expect(pack.items[2].warnings).toEqual(['order']);
  });

  it('two tours in one file, each numbered from 1', () => {
    const tour = ['1.', 'q', 'პასუხი: a', 'ავტორი: x', '2.', 'q', 'პასუხი: b', 'ავტორი: x'];
    const pack = parsePack(p('T', 'I ტური', ...tour, 'II ტური', ...tour));
    expect(answers(pack)).toEqual(['a', 'b', 'a', 'b']);
    expect(pack.items.flatMap((it) => it.warnings)).toEqual([]);
    expect(pack.items[1].a.author).toBe('x'); // the tour heading is not part of the author
    expect(pack.subtitle).toBe('I ტური');
  });

  it('a file that starts at 13, and a warm-up question numbered 0', () => {
    expect(parsePack(flat(block('13.'), block('14.'))).items.length).toBe(2);
    const pack = parsePack(p('T', '0.', 'warm-up', 'პასუხი: z', '1.', 'q', 'პასუხი: a'));
    expect(pack.title).toBe('T');
    expect(pack.subtitle).toBeUndefined();
    expect(answers(pack)).toEqual(['z', 'a']);
  });

  it('a date or a decimal at the start of a line is not a question number', () => {
    const pack = parsePack(
      p(
        'T',
        '01.11.2025',
        '1.',
        '2.5 million people live there.',
        'პასუხი: a',
        '2.',
        'q',
        'პასუხი: b',
      ),
    );
    expect(pack.title).toBe('T');
    expect(pack.items[0].q.text).toBe('2.5 million people live there.');
    expect(answers(pack)).toEqual(['a', 'b']);
  });

  it('numbered lists in a handout, a comment and the parts of a triplet', () => {
    const pack = parsePack(
      p(
        ...['T', '1.', '[დასარიგებელი მასალა:', '1. x', '2. y', '3. z]', 'q', 'პასუხი: a'],
        ...['კომენტარი: three reasons:', '1. one', '2. two', '3. three'],
        ...['2.', 'ტრიპლეტი.', '1. first', '2. second', '3. third', 'პასუხი: b'],
        ...['3.', 'q', 'პასუხი: c'],
      ),
    );
    expect(answers(pack)).toEqual(['a', 'b', 'c']);
    expect(pack.items[0].q.handoutText).toBe('1. x\n2. y\n3. z');
    expect(pack.items[0].a.comment).toBe('three reasons:\n1. one\n2. two\n3. three');
    expect(pack.items[1].q.blitz?.parts).toHaveLength(3);
  });

  it('other ways of writing the number', () => {
    for (const style of [
      ['კითხვა 1', 'კითხვა 2'],
      ['კითხვა №1.', 'კითხვა №2.'],
      ['1)', '2)'],
      ['1 .', '№2.'],
    ]) {
      const pack = parsePack(p('T', style[0], 'q', 'პასუხი: a', style[1], 'q', 'პასუხი: b'));
      expect(answers(pack), style.join(' / ')).toEqual(['a', 'b']);
      expect(pack.items.map((it) => it.q.text)).toEqual(['q', 'q']);
    }
  });

  it('a line under the number that only looks like another number', () => {
    const pack = parsePack(
      p(
        'T',
        '1.',
        'კითხვა 1',
        'პასუხი: a',
        '2.',
        'q',
        'პასუხი:',
        '3.',
        'კომენტარი: c',
        '3.',
        'q',
        'პასუხი: c',
      ),
    );
    expect(pack.items.map((it) => it.q.text)).toEqual(['კითხვა 1', 'q', 'q']);
    expect(answers(pack)).toEqual(['a', '3.', 'c']);
  });

  it('"N." with "კითხვა N" under it, from the first question to the last', () => {
    const lines = ['T'];
    for (let n = 1; n <= 6; n++) lines.push(`${n}.`, `კითხვა ${n}`, `პასუხი: a${n}`);
    const pack = parsePack(p(...lines));
    expect(pack.items.map((it) => it.q.text)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `კითხვა ${n}`));
    expect(answers(pack)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `a${n}`));
    expect(pack.items.flatMap((it) => it.warnings)).toEqual([]);
  });

  it('numbers that Word adds itself', () => {
    const own = (text: string) => ({ text, images: [] as string[], numbered: 1 });
    const pack = parsePack([
      ...p('T'),
      own('q one'),
      ...p('პასუხი: a', 'წყარო: s'),
      own('q two'),
      ...p('პასუხი: b'),
    ]);
    expect(pack.items.map((it) => it.q.text)).toEqual(['q one', 'q two']);
    expect(answers(pack)).toEqual(['a', 'b']);
  });

  it('flags two answers under one number when nothing tells the questions apart', () => {
    const [it1] = parsePack(p('T', '1.', 'q', 'პასუხი: a', 'another question', 'პასუხი: b')).items;
    expect(it1.warnings).toEqual(['twoAnswers']);
  });
});

describe('parsePack — labels as people really type them', () => {
  const p = (...lines: string[]) => lines.map((text) => ({ text, images: [] as string[] }));
  const one = (...lines: string[]) => parsePack(p('T', '1.', 'question', ...lines)).items[0];

  it('reads the answer whatever follows the word', () => {
    for (const line of [
      'პასუხი - secret',
      'პასუხი. secret',
      'პასუხი：secret',
      '- პასუხი: secret',
      'პასუხები: secret',
      'Answer: secret',
      'Ответ: secret',
    ]) {
      const it1 = one(line);
      expect(it1.a.answer, line).toBe('secret');
      expect(JSON.stringify(it1.q), line).not.toContain('secret');
    }
    expect(one('პასუხი', 'secret').a.answer).toBe('secret');
  });

  it('keeps the answers of a duplet apart, however they are given', () => {
    expect(one('პასუხი 1: x', 'პასუხი 2: y').a.answer).toBe('1. x\n2. y');
    const [it1] = parsePack(
      p('T', '1.', 'დუპლეტი.', 'ა. first', 'პასუხი: x', 'ბ. second', 'პასუხი: y', 'კომენტარი: c'),
    ).items;
    expect(it1.q.blitz?.parts).toEqual(['ა. first', 'ბ. second']);
    expect(it1.a.answer).toBe('ა. x\nბ. y');
    expect(it1.a.comment).toBe('c');
    expect(it1.warnings).toEqual([]);
  });

  it('takes an answer written on the question line out of the question, and says so', () => {
    const [it1] = parsePack(p('T', '1.', 'What is it? პასუხი: secret')).items;
    expect(it1.q.text).toBe('What is it?');
    expect(it1.a.answer).toBe('secret');
    expect(it1.warnings).toEqual(['answerInText']);
  });

  it('does not take a label word in running text for a label', () => {
    const it1 = one('წყარო - a spring in the hills', 'პასუხი 5 letters long', 'პასუხი: a');
    expect(it1.q.text).toBe('question\nწყარო - a spring in the hills\nპასუხი 5 letters long');
    expect(it1.a.answer).toBe('a');
  });

  it('reads the short handout label', () => {
    expect(one('[დასარიგებელი: a quote]', 'პასუხი: a').q.handoutText).toBe('a quote');
    expect(one('დასარიგებელი: a quote', 'პასუხი: a').q.handoutText).toBe('a quote');
  });

  it('keeps every picture and every part of a long blitz', () => {
    const paras = [
      ...p('T', '1.'),
      { text: '', images: ['data:a', 'data:b'] },
      ...p('question', 'პასუხი: a'),
    ];
    const [it1] = parsePack(paras).items;
    expect(it1.q.handoutImages).toEqual(['data:a', 'data:b']);
    expect(it1.warnings).toEqual(['manyImages']);
    expect(splitBlitz('ბლიცი\nა. 1\nბ. 2\nგ. 3\nდ. 4\nე. 5')?.parts).toHaveLength(5);
  });

  it('keeps the address of a linked word in the sources, and nowhere else', () => {
    const link = `${LINK_OPEN}https://example.com/x${LINK_CLOSE}`;
    const it1 = parsePack(p('T', '1.', `question${link}`, 'პასუხი: a', `წყარო: Wikipedia${link}`))
      .items[0];
    expect(it1.q.text).toBe('question');
    expect(it1.a.sources).toEqual(['Wikipedia', 'https://example.com/x']);
  });

  it('leaves a stray line between two questions out of the author', () => {
    const [it1, it2] = parsePack(
      p('T', '1.', 'q', 'პასუხი: a', 'ავტორი: x', '', 'break, 10 minutes', '2.', 'q', 'პასუხი: b'),
    ).items;
    expect(it1.a.author).toBe('x');
    expect(it2.a.answer).toBe('b');
    const [wrapped] = parsePack(p('T', '1.', 'q', 'პასუხი: a', 'ავტორები: x, y და', 'z')).items;
    expect(wrapped.a.author).toBe('x, y და\nz');
  });
});

// Made-up pack generated by scripts/make-demo-pack.cjs — safe to assert on text.
describe('parsePack — an answer never lands in the published question', () => {
  const p = (...lines: string[]) => lines.map((text) => ({ text, images: [] as string[] }));

  it('reads a field label that follows a soft line break', () => {
    const [it1] = parsePack(p('T', '1.', 'question text\nპასუხი: secret\nკომენტარი: why')).items;
    expect(it1.q.text).toBe('question text');
    expect(it1.a.answer).toBe('secret');
    expect(it1.a.comment).toBe('why');
  });

  it('treats a picture in the answer paragraph as the answer image', () => {
    const paras = [
      ...p('T', '1.', 'question text'),
      { text: 'პასუხი: secret', images: ['data:image/png;base64,AAAA'] },
    ];
    const [it1] = parsePack(paras).items;
    expect(it1.q.handoutImage).toBeUndefined();
    expect(it1.a.answerImage).toBe('data:image/png;base64,AAAA');
  });

  it('still treats a picture in the question as the handout', () => {
    const paras = [
      ...p('T', '1.'),
      { text: 'question text', images: ['data:image/png;base64,BBBB'] },
      ...p('პასუხი: secret'),
    ];
    const [it1] = parsePack(paras).items;
    expect(it1.q.handoutImage).toBe('data:image/png;base64,BBBB');
    expect(it1.a.answerImage).toBeUndefined();
  });

  it('ends an unclosed handout bracket at the answer', () => {
    const [it1, it2] = parsePack(
      p(
        'T',
        '1.',
        'question text',
        '[დასარიგებელი მასალა: some text',
        'პასუხი: secret',
        'კომენტარი: why',
        '2.',
        'next',
        'პასუხი: b',
      ),
    ).items;
    expect(it1.q.handoutText).toBe('some text');
    expect(it1.a.answer).toBe('secret');
    expect(JSON.stringify(it1.q)).not.toContain('secret');
    expect(it2.q.text).toBe('next');
  });

  it('closes a handout bracket that ends with a full stop', () => {
    const [it1] = parsePack(
      p('T', '1.', 'question text', '[დასარიგებელი მასალა: some text].', 'პასუხი: secret'),
    ).items;
    expect(it1.q.handoutText).toBe('some text');
    expect(it1.a.answer).toBe('secret');
  });
});

describe('parsePack — fixtures/demo-pack.docx', () => {
  let pack: ParsedPack;
  const item = (n: number) => pack.items[n - 1];
  const where = (f: (it: ParsedPack['items'][number]) => unknown) =>
    pack.items.filter(f).map((it) => it.q.n);

  beforeAll(async () => {
    const { value } = await mammoth.convertToHtml({
      buffer: readFileSync('fixtures/demo-pack.docx'),
    });
    pack = parsePack(htmlToParas(value));
  });

  it('reads the header', () => {
    expect(pack.title).toBe('სადემონსტრაციო ლიგა');
    expect(pack.subtitle).toBe('ტური 3 — დეკემბერი');
    expect(pack.authors).toBe('ნინო მაგალითაძე, გიორგი ნიმუშაძე');
  });

  it('finds 12 questions and flags the one without an answer', () => {
    expect(pack.items.map((it) => it.q.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(where((it) => it.warnings.length)).toEqual([2]);
    expect(item(2).warnings).toEqual(['noAnswer']);
  });

  it('reads handouts, images, notes and accepted answers', () => {
    expect(where((it) => it.q.handoutImage)).toEqual([3]);
    expect(where((it) => it.a.answerImage)).toEqual([8]);
    expect(item(4).q.handoutText).toBe('ა ბ გ დ ე ვ ზ ? თ');
    expect(item(10).q.handoutText).toBe('„___!“ — წამოიძახა მან და ქუჩაში გავარდა.');
    expect(where((it) => it.q.readerNote)).toEqual([6]);
    expect(item(6).q.text.startsWith('ამ ქალაქის')).toBe(true);
    expect(where((it) => it.a.accepted)).toEqual([3, 9, 12]);
  });

  it('reads fields and multi-line sources', () => {
    expect(item(1).a.answer).toBe('ეიფელის კოშკი');
    expect(item(1).a.author).toBe('ნინო მაგალითაძე');
    expect(item(3).a.sources.length).toBe(2);
    expect(item(5).a.sources).toEqual([
      'NASA JPL — Voyager, The Golden Record',
      'https://voyager.jpl.nasa.gov/golden-record/',
      'https://en.wikipedia.org/wiki/Voyager_Golden_Record',
    ]);
    expect(item(9).q.text.split('\n').length).toBe(4);
  });
});

describe('splitBlitz — duplets and triplets', () => {
  it('splits a triplet into its parts and keeps the introduction', () => {
    const blitz = splitBlitz('ტრიპლეტი. intro\nა. first\nბ. second\nგ. third');
    expect(blitz).toEqual({
      intro: 'ტრიპლეტი. intro',
      parts: ['ა. first', 'ბ. second', 'გ. third'],
    });
  });

  it('reads a duplet numbered with digits, and lines that continue a part', () => {
    const blitz = splitBlitz('დუპლეტი\n1) first\nmore of the first\n2) second');
    expect(blitz?.intro).toBe('დუპლეტი');
    expect(blitz?.parts).toEqual(['1) first\nmore of the first', '2) second']);
  });

  it('leaves ordinary questions alone, even ones with a list in them', () => {
    expect(splitBlitz('A question.\nა. one\nბ. two')).toBeNull();
    expect(splitBlitz('ტრიპლეტი without any parts')).toBeNull();
    expect(splitBlitz('ტრიპლეტი\nა. only one part')).toBeNull();
  });

  it('is found in the demo pack, with the full text still intact', async () => {
    const { value } = await mammoth.convertToHtml({
      buffer: readFileSync('fixtures/demo-pack.docx'),
    });
    const q = parsePack(htmlToParas(value)).items[8].q;
    expect(q.blitz?.parts).toHaveLength(3);
    expect(q.text).toContain(q.blitz!.parts[2]);
  });
});
