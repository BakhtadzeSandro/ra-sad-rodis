import { linkify } from './links';

describe('linkify', () => {
  const hrefs = (text: string) => linkify(text).flatMap((p) => p.href ?? []);

  it('finds every address on a line and keeps the text around them', () => {
    expect(linkify('see https://a.ge/x; https://b.ge/y.')).toEqual([
      { text: 'see ' },
      { text: 'https://a.ge/x', href: 'https://a.ge/x' },
      { text: '; ' },
      { text: 'https://b.ge/y', href: 'https://b.ge/y' },
      { text: '.' },
    ]);
  });

  it('leaves sentence punctuation and outer brackets out of the address', () => {
    expect(hrefs('(https://d.ge)')).toEqual(['https://d.ge']);
    expect(hrefs('https://en.wikipedia.org/wiki/Solaris_(film).')).toEqual([
      'https://en.wikipedia.org/wiki/Solaris_(film)',
    ]);
  });

  it('links nothing but web addresses', () => {
    expect(linkify('a book, p. 12')).toEqual([{ text: 'a book, p. 12' }]);
    expect(hrefs('javascript:alert(1) data:text/html,x http://')).toEqual([]);
  });
});
