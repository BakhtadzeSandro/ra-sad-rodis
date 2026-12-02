import mammoth from 'mammoth';
import { Para, ParsedPack, parsePack } from './parse-pack';

const BLOCKS = 'p,li,h1,h2,h3,h4,h5,h6';
const MAX_SIDE = 1280;
/** Above this (data-URL length) an image is flagged on the review page. */
export const BIG_IMAGE = 700_000;

/** mammoth HTML -> paragraphs in document order, text and images kept together. */
export function htmlToParas(html: string): Para[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: Para[] = [];
  doc.body.querySelectorAll(BLOCKS).forEach((el) => {
    if (el.querySelector(BLOCKS)) return; // only leaf blocks
    const images = Array.from(
      el.querySelectorAll('img'),
      (i) => i.getAttribute('src') ?? '',
    ).filter(Boolean);
    el.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    out.push({ text: el.textContent ?? '', images });
  });
  return out;
}

/** Firestore holds at most 1 MiB per document; leave room for the rest of the question. */
const MAX_IMAGE = 900_000;

/**
 * Re-encodes an image so that every browser can show it and it fits in the database:
 * WebP (JPEG where WebP cannot be written), shrinking until it is small enough.
 * Returns null when the image cannot be read at all (e.g. EMF/WMF drawings from Word).
 */
async function compress(src: string): Promise<string | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    if (!longest) return null;
    let best: string | null = null;
    for (const [side, quality] of [
      [MAX_SIDE, 0.8],
      [MAX_SIDE, 0.6],
      [960, 0.6],
      [720, 0.5],
    ] as const) {
      const scale = Math.min(1, side / longest);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      const ctx = canvas.getContext('2d')!;
      // JPEG has no transparency; handouts are meant for a light sheet anyway
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let out = canvas.toDataURL('image/webp', quality);
      if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', quality);
      best = out;
      if (out.length <= BIG_IMAGE) break;
    }
    return best && best.length <= MAX_IMAGE ? best : null;
  } catch {
    return null;
  }
}

export async function readDocx(file: File): Promise<ParsedPack> {
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const pack = parsePack(htmlToParas(value));
  for (const it of pack.items) {
    let dropped = false;
    if (it.q.handoutImage) {
      const image = await compress(it.q.handoutImage);
      if (image) it.q.handoutImage = image;
      else {
        delete it.q.handoutImage;
        dropped = true;
      }
    }
    if (it.a.answerImage) {
      const image = await compress(it.a.answerImage);
      if (image) it.a.answerImage = image;
      else {
        delete it.a.answerImage;
        dropped = true;
      }
    }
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
