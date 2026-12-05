import { fold, mask } from './chat-filter';
import { tidy } from './chat-store';

const starred = (text: string) => /\*/.test(mask(text));

describe('chat filter', () => {
  it('leaves ordinary talk alone', () => {
    for (const text of [
      'ეს კარგი კითხვა იყო, ვიცოდი!',
      'ტრაქტორი და ტრაკტორი ორივე წერია, სირია კი ქვეყანაა',
      'სირცხვილია, სირბილით მოვედი, სირთულე არ იყო',
      'ბოზბაში გემრიელია, რეჟიმი მკაცრი',
      'გამარჯობა, ხმა არ ისმის, გაიმეორე რა',
      'привет, себя не похвалишь — никто не похвалит',
      'хлеб, учебник, небо, тебе, ребята, мебель, поезд, рубля, корабля',
      'надо подстраховать, не страхуй, похудеть, выхухоль, победит',
      'мандарин и мандат, педикюр',
      'nice style, the class passed the assessment',
      'kargi kitxva iyo, pasuxi vicodi',
      'Siri says hello to Nahuatl speakers',
      '2024 წელს 100 კითხვა ვითამაშეთ :)',
    ])
      expect(mask(text), text).toBe(text);
  });

  it('stars out Georgian swearing, in Georgian and in Latin letters', () => {
    for (const text of [
      'ყლეო',
      'შენი მუტელი',
      'ბოზი ხარ',
      'ნაბიჭვარი',
      'ტრაკში',
      'დედამოტყნული',
      'მოვტყან',
      'ჩათლახი',
      'yleo',
      'bozi xar',
      'nabichvari',
      'dedamotynuli',
      'chatlaxi',
    ])
      expect(starred(text), text).toBe(true);
  });

  it('stars out Russian swearing, however it is typed', () => {
    for (const text of [
      'сука',
      'блять',
      'иди нахуй',
      'пиздец',
      'заебал',
      'ёбаный',
      'долбоёб',
      'suka blyat',
      'pizdec',
      'naxuy',
      'ბლიად',
      'სუკა',
    ])
      expect(starred(text), text).toBe(true);
  });

  it('stars out English swearing', () => {
    expect(starred('what the fuck')).toBe(true);
    expect(starred('sh1t happens')).toBe(true);
  });

  it('is not fooled by stretched letters, capitals or look-alike letters', () => {
    expect(starred('СУУУКА')).toBe(true);
    expect(starred('ყლეეეეო')).toBe(true);
    expect(starred('cyka')).toBe(false); // Latin only: not a Russian word
    expect(starred('cукa')).toBe(true); // Latin "c" and "a" among Cyrillic letters
    expect(fold('BLYAAAT')).toBe('blyat');
  });

  it('hides only the word, and keeps the length of the message', () => {
    expect(mask('ეს რა ყლეობაა, ხალხო')).toBe('ეს რა *******, ხალხო');
    expect(mask('ну ты и сука!')).toBe('ну ты и ****!');
  });
});

describe('tidy', () => {
  it('makes one clean line', () => {
    expect(tidy('  გამარჯობა \n\n ყველას\t! ')).toBe('გამარჯობა ყველას !');
  });

  it('drops characters that are not seen but reorder or break text', () => {
    expect(tidy('a\u202Eb\u200Bc\u0000d')).toBe('a b c d');
  });

  it('never goes over the limit', () => {
    expect(tidy('x'.repeat(500))).toHaveLength(200);
    expect(tidy('long name here', 8)).toBe('long nam');
  });
});
