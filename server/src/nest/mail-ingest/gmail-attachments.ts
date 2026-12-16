import sharp from 'sharp';
import jsQR from 'jsqr';
import { createWorker, OEM } from 'tesseract.js';

let busy = false;
const waiting = new Set<() => void>();

async function acquireReader() {
  if (!busy) {
    busy = true;
    return;
  }
  if (waiting.size >= 4) throw new Error('Attachment queue full');
  await new Promise<void>((resolve, reject) => {
    const resume = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      waiting.delete(resume);
      reject(new Error('Attachment queue timeout'));
    }, 15000);
    waiting.add(resume);
  });
}

async function imageText(data: Buffer) {
  const image = sharp(data, { limitInputPixels: 12000000 });
  const metadata = await image.metadata();
  if (!['png', 'jpeg', 'webp'].includes(metadata.format ?? '')) return '';
  image.resize(1400, 1600, { fit: 'inside', withoutEnlargement: true }).flatten().toColourspace('srgb').ensureAlpha();
  const pixels = await image.clone().raw().toBuffer({ resolveWithObject: true });
  const code = jsQR(new Uint8ClampedArray(pixels.data), pixels.info.width, pixels.info.height)?.data;
  const reference = code?.match(/^(?:ticket|booking|confirmation|reservation)[: #]+[A-Z0-9-]{4,32}$/i)?.[0];
  if (reference) return reference;
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    langPath: require('@tesseract.js-data/eng').langPath, cacheMethod: 'none', gzip: true,
  });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      worker.recognize(await image.png().toBuffer()),
      new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('OCR timeout')), 8000); }),
    ]);
    return result.data.text.slice(0, 4096);
  } finally {
    clearTimeout(timeout);
    await worker.terminate();
  }
}

const maxAttachmentBytes = 4000000;
type Attachment = { fileName: string; data: Buffer; inline?: boolean };

function priority(file: Attachment) {
  if (/ticket|boarding|itinerary|reservation|booking|receipt|invoice|confirmation|voucher/i.test(file.fileName)) return 0;
  if (/\.(pdf|ics|eml)$/i.test(file.fileName)) return 1;
  return file.inline ? 3 : 2;
}

export function discoveryAttachments(files: readonly Attachment[]) {
  return files.filter(file => file.data.length > 0 && file.data.length <= maxAttachmentBytes &&
    /\.(pdf|ics|eml|png|jpe?g|webp)$/i.test(file.fileName) &&
    (!file.inline || file.data.length > 16000 || priority(file) <= 1))
    .sort((left, right) => priority(left) - priority(right)).slice(0, 3);
}

export async function attachmentText(file: Attachment, forward: (raw: Buffer) => string) {
  if (file.data.length > maxAttachmentBytes) return '';
  if (/\.eml$/i.test(file.fileName)) return forward(file.data).slice(0, 8192);
  if (/\.ics$/i.test(file.fileName)) return file.data.toString('utf8', 0, 32000).replace(/\r?\n[ \t]/g, '')
    .split(/\r?\n/).filter(line => /^(SUMMARY|LOCATION|DTSTART|DTEND|STATUS)[:;]/i.test(line))
    .join('\n').replace(/:(\d{4})(\d\d)(\d\d)/g, ':$1-$2-$3').slice(0, 4096);
  if (!/\.(pdf|png|jpe?g|webp)$/i.test(file.fileName)) return '';
  await acquireReader();
  try {
    if (!/\.pdf$/i.test(file.fileName)) return await imageText(file.data);
    if (!file.data.subarray(0, 5).equals(Buffer.from('%PDF-'))) return '';
    const { PDFParse } = await import('pdf-parse');
    const pdf = new PDFParse({ data: Uint8Array.from(file.data), maxImageSize: 12000000 });
    try {
      const text = await pdf.getText({ first: 3, pageJoiner: '' });
      const lines: string[] = [];
      for (const page of text.pages.slice(0, 3)) {
        const searchable = page.text.trim().slice(0, 4096);
        if (searchable.length > 32) {
          lines.push(searchable);
          continue;
        }
        const shot = await pdf.getScreenshot({ partial: [page.num], desiredWidth: 1000, imageDataUrl: false });
        const scanned = shot.pages[0] ? await imageText(Buffer.from(shot.pages[0].data)) : '';
        if (searchable && !scanned.includes(searchable)) lines.push(searchable);
        if (scanned) lines.push(scanned);
      }
      return lines.join('\n');
    } finally { await pdf.destroy(); }
  } finally {
    const next = waiting.values().next().value;
    if (next) {
      waiting.delete(next);
      next();
    } else busy = false;
  }
}