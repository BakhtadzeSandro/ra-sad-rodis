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

/** Re-encode to WebP, longest side <= 1280px. Falls back to the original on failure. */
async function compress(src: string): Promise<string> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL('image/webp', 0.8);
    return out.startsWith('data:image/webp') && out.length < src.length ? out : src;
  } catch {
    return src;
  }
}

export async function readDocx(file: File): Promise<ParsedPack> {
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const pack = parsePack(htmlToParas(value));
  for (const it of pack.items) {
    if (it.q.handoutImage) it.q.handoutImage = await compress(it.q.handoutImage);
    if (it.a.answerImage) it.a.answerImage = await compress(it.a.answerImage);
    if (
      (it.q.handoutImage?.length ?? 0) > BIG_IMAGE ||
      (it.a.answerImage?.length ?? 0) > BIG_IMAGE
    ) {
      it.warnings.push('bigImage');
    }
  }
  return pack;
}
