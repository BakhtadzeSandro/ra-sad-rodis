import mammoth from 'mammoth';
import { LINK_CLOSE, LINK_OPEN, Para, ParsedPack, parsePack } from './parse-pack';

const BLOCKS = 'p,li,h1,h2,h3,h4,h5,h6';
const MAX_SIDE = 1280;
/** Above this (data-URL length) an image is flagged on the review page. */
export const BIG_IMAGE = 700_000;

const SUPERSCRIPT: Record<string, string> = {
  ...Object.fromEntries([...'⁰¹²³⁴⁵⁶⁷⁸⁹'].map((ch, i) => [String(i), ch])),
  '+': '⁺',
  '-': '⁻',
  '−': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
};
const SUBSCRIPT: Record<string, string> = {
  ...Object.fromEntries([...'₀₁₂₃₄₅₆₇₈₉'].map((ch, i) => [String(i), ch])),
  '+': '₊',
  '-': '₋',
  '−': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
};

/** 10² must not turn into 102, nor H₂O into H2O, when the formatting is dropped. */
function keepScript(el: Element, map: Record<string, string>, mark: string) {
  if (el.querySelector('a,img')) return; // a footnote reference, or a picture
  const text = el.textContent ?? '';
  const chars = Array.from(text, (ch) => map[ch]);
  if (chars.every(Boolean)) el.replaceWith(chars.join(''));
  else if (/\d/.test(text)) el.replaceWith(`${mark}(${text})`);
}

/** mammoth HTML -> paragraphs in document order, text and images kept together. */
export function htmlToParas(html: string): Para[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: Para[] = [];
  doc.body.querySelectorAll('sup').forEach((el) => keepScript(el, SUPERSCRIPT, '^'));
  doc.body.querySelectorAll('sub').forEach((el) => keepScript(el, SUBSCRIPT, '_'));
  // a linked word keeps its address: the parser shows it where sources are listed
  doc.body.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') ?? '';
    const shown = (a.textContent ?? '').trim();
    if (/^https?:\/\//i.test(href) && shown && !/^(https?:\/\/|www\.)/i.test(shown))
      a.after(LINK_OPEN + href + LINK_CLOSE);
  });
  doc.body.querySelectorAll(BLOCKS).forEach((el) => {
    if (el.querySelector(BLOCKS)) return; // only leaf blocks
    const images = Array.from(
      el.querySelectorAll('img'),
      (i) => i.getAttribute('src') ?? '',
    ).filter(Boolean);
    el.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    const para: Para = { text: el.textContent ?? '', images };
    // numbered by Word itself: the number is nowhere in the text
    const list = el.tagName === 'LI' ? el.parentElement : null;
    if (list?.tagName === 'OL')
      para.numbered = Array.from(list.children).filter((c) => c.tagName === 'LI').length;
    out.push(para);
  });
  return out;
}

/** Firestore holds at most 1 MiB per document; leave room for the rest of the question. */
const MAX_IMAGE = 900_000;

type Picture = HTMLImageElement | HTMLCanvasElement;
const sizeOf = (p: Picture) =>
  p instanceof HTMLImageElement
    ? { width: p.naturalWidth, height: p.naturalHeight }
    : { width: p.width, height: p.height };

/** null when the image cannot be read at all (e.g. EMF/WMF drawings from Word). */
async function load(src: string): Promise<HTMLImageElement | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    return Math.max(img.naturalWidth, img.naturalHeight) ? img : null;
  } catch {
    return null;
  }
}

function blank(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d')!;
  // JPEG has no transparency; handouts are meant for a light sheet anyway
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

/**
 * Re-encodes an image so that every browser can show it and it fits in the database:
 * WebP (JPEG where WebP cannot be written), shrinking until it is small enough.
 */
function encode(picture: Picture): string | null {
  const { width, height } = sizeOf(picture);
  const longest = Math.max(width, height);
  let best: string | null = null;
  for (const [side, quality] of [
    [MAX_SIDE, 0.8],
    [MAX_SIDE, 0.6],
    [960, 0.6],
    [720, 0.5],
  ] as const) {
    const scale = Math.min(1, side / longest);
    const { canvas, ctx } = blank(width * scale, height * scale);
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    let out = canvas.toDataURL('image/webp', quality);
    if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', quality);
    best = out;
    if (out.length <= BIG_IMAGE) break;
  }
  return best && best.length <= MAX_IMAGE ? best : null;
}

const ROW_HEIGHT = 640;
const GAP = 16;

/** Several pictures of one question, side by side on one sheet (rows of two or three). */
function sheet(pictures: HTMLImageElement[]): HTMLCanvasElement {
  const perRow = pictures.length <= 2 ? 2 : pictures.length <= 4 ? 2 : 3;
  const rows: { img: HTMLImageElement; width: number }[][] = [];
  pictures.forEach((img, i) => {
    if (i % perRow === 0) rows.push([]);
    rows.at(-1)!.push({ img, width: (img.naturalWidth / img.naturalHeight) * ROW_HEIGHT });
  });
  const rowWidth = (row: (typeof rows)[number]) =>
    row.reduce((sum, cell) => sum + cell.width, 0) + GAP * (row.length - 1);
  const width = Math.max(...rows.map(rowWidth));
  const { canvas, ctx } = blank(width, rows.length * ROW_HEIGHT + GAP * (rows.length - 1));
  rows.forEach((row, r) => {
    let x = (width - rowWidth(row)) / 2;
    for (const cell of row) {
      ctx.drawImage(cell.img, x, r * (ROW_HEIGHT + GAP), cell.width, ROW_HEIGHT);
      x += cell.width + GAP;
    }
  });
  return canvas;
}

/** One stored image out of a question's pictures. `lost` when some could not be read. */
async function prepare(sources: string[]): Promise<{ image: string | null; lost: boolean }> {
  const loaded = await Promise.all(sources.map(load));
  const pictures = loaded.filter((p) => !!p);
  const lost = pictures.length < sources.length;
  if (!pictures.length) return { image: null, lost };
  try {
    const image = encode(pictures.length === 1 ? pictures[0] : sheet(pictures));
    return { image, lost: lost || !image };
  } catch {
    return { image: null, lost: true };
  }
}

export async function readDocx(file: File): Promise<ParsedPack> {
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const pack = parsePack(htmlToParas(value));
  for (const it of pack.items) {
    let dropped = false;
    if (it.q.handoutImage) {
      const { image, lost } = await prepare(it.q.handoutImages ?? [it.q.handoutImage]);
      if (image) it.q.handoutImage = image;
      else delete it.q.handoutImage;
      dropped ||= lost;
    }
    delete it.q.handoutImages;
    if (it.a.answerImage) {
      const { image, lost } = await prepare(it.a.answerImages ?? [it.a.answerImage]);
      if (image) it.a.answerImage = image;
      else delete it.a.answerImage;
      dropped ||= lost;
    }
    delete it.a.answerImages;
    if (dropped) {
      it.warnings.push('badImage');
      if (!it.q.text && !it.q.handoutText && !it.q.handoutImage && !it.warnings.includes('empty'))
        it.warnings.push('empty');
    } else if (
      (it.q.handoutImage?.length ?? 0) > BIG_IMAGE ||
      (it.a.answerImage?.length ?? 0) > BIG_IMAGE
    ) {
      it.warnings.push('bigImage');
    }
  }
  return pack;
}
