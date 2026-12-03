export interface TextPart {
  text: string;
  /** Set when this part is a web address. */
  href?: string;
}

const URL_RE = /https?:\/\/[^\s<>"]+/gi;
/** Punctuation that ends the sentence rather than the address. */
const TRAILING = /[.,;:!?'»”…]$/;

/** Splits a line into plain text and the web addresses in it, so each address can be a link. */
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let at = 0;
  for (const m of text.matchAll(URL_RE)) {
    let url = m[0];
    for (;;) {
      // a closing bracket belongs to the address only if its opening one does ("…/Solaris_(film)")
      const unmatched =
        (url.endsWith(')') && !url.includes('(')) || (url.endsWith(']') && !url.includes('['));
      if (!TRAILING.test(url) && !unmatched) break;
      url = url.slice(0, -1);
    }
    if (!/^https?:\/\/[^/]/i.test(url)) continue;
    if (m.index > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ text: url, href: url });
    at = m.index + url.length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}
