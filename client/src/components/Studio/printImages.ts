/**
 * Loading a book's photographs into its print view a few at a time.
 *
 * The sheets carry each photo's source in `PRINT_SRC_ATTR` rather than in
 * `src` (see bookRender.ts), so nothing loads until this hands the sources
 * over. A handful run at once: enough to keep the connection busy, few enough
 * that a book of several hundred originals does not exhaust the browser
 * (#3102). A photo that fails is asked for once more before it is left blank,
 * and one that never answers is given up on after a while, so the Save button
 * always comes on in the end.
 */

import { PRINT_SRC_ATTR } from './bookRender';

const PRINT_IMAGES = {
  concurrency: 4,
  timeoutMs: 60_000,
  retries: 1,
  /** Pixels per inch a printed photo needs; more is dead weight in the PDF (#3431). */
  targetPpi: 300,
  /** CSS pixels per inch, which is how the print view measures a photo's box. */
  cssPpi: 96,
  jpegQuality: 0.9,
  /** The least opaque a pixel may be and still count as solid: resampling can round 255 down a little. */
  solidAlpha: 250,
  /** Pixels read back at once while looking for transparency, so a full spread is never copied whole. */
  scanPixels: 1_000_000,
} as const;

/**
 * The pixel size a photo should be resampled to so it prints at about 300 ppi,
 * or null when it already has no more pixels than that needs.
 *
 * `boxW`/`boxH` is the size of the `<img>` box in CSS pixels; `fit` is how the
 * picture fills it. A photo that fills or crops the box is scaled to cover it,
 * so the side that decides the resolution is the one with the larger scale.
 */
export function printTargetSize(
  naturalW: number,
  naturalH: number,
  boxW: number,
  boxH: number,
  fit: string = 'fill'
): { width: number; height: number } | null {
  if (!(naturalW > 0 && naturalH > 0 && boxW > 0 && boxH > 0)) return null;
  const scaleX = boxW / naturalW;
  const scaleY = boxH / naturalH;
  // CSS pixels the picture covers per source pixel; fill stretches each axis on its own.
  const cover = fit === 'contain' || fit === 'scale-down' ? Math.min(scaleX, scaleY) : Math.max(scaleX, scaleY);
  const sx = fit === 'fill' ? scaleX : cover;
  const sy = fit === 'fill' ? scaleY : cover;
  const need = PRINT_IMAGES.targetPpi / PRINT_IMAGES.cssPpi;
  const factorX = Math.min(1, need * sx);
  const factorY = Math.min(1, need * sy);
  // Only worth redrawing when it saves a good share of the pixels.
  if (factorX * factorY > 0.8) return null;
  return {
    width: Math.max(1, Math.round(naturalW * factorX)),
    height: Math.max(1, Math.round(naturalH * factorY)),
  };
}

/** Whether anything drawn on the canvas lets the page show through. */
function hasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const rows = Math.max(1, Math.floor(PRINT_IMAGES.scanPixels / width));
  for (let y = 0; y < height; y += rows) {
    const { data } = ctx.getImageData(0, y, width, Math.min(rows, height - y));
    for (let i = 3; i < data.length; i += 4) if (data[i] < PRINT_IMAGES.solidAlpha) return true;
  }
  return false;
}

/**
 * Redraw a loaded photo at its print size and return it as a data URL: a JPEG,
 * or a PNG when the page shows through it. Null when it is not larger than
 * needed or cannot be redrawn. The print engine otherwise re-rasterises a
 * cropped or shaped photo losslessly at camera resolution, tens of megabytes
 * each (#3431).
 */
export function downsampleForPrint(
  img: HTMLImageElement,
  box?: { width: number; height: number; fit: string }
): string | null {
  const size = box
    ? printTargetSize(img.naturalWidth, img.naturalHeight, box.width, box.height, box.fit)
    : printTargetSize(
        img.naturalWidth,
        img.naturalHeight,
        img.offsetWidth,
        img.offsetHeight,
        img.ownerDocument.defaultView?.getComputedStyle(img).objectFit || 'fill'
      );
  if (!size) return null;
  const canvas = img.ownerDocument.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, size.width, size.height);
  // JPEG has no alpha, so a cut-out would print as a box over the page behind it.
  if (hasTransparency(ctx, size.width, size.height)) return canvas.toDataURL('image/png');
  return canvas.toDataURL('image/jpeg', PRINT_IMAGES.jpegQuality);
}

export interface PrintImageOptions {
  concurrency?: number;
  timeoutMs?: number;
  /** Called after each photo has loaded or been given up on. */
  onProgress?: (done: number, total: number) => void;
}

/** Point `img` at `src` and resolve with whether it loaded, or false after `timeoutMs`. */
function loadOne(img: HTMLImageElement, src: string, timeoutMs: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      img.removeEventListener('load', onLoad);
      img.removeEventListener('error', onError);
      resolve(ok);
    };
    const onLoad = () => finish(true);
    const onError = () => finish(false);
    const timer = setTimeout(() => finish(false), timeoutMs);
    img.addEventListener('load', onLoad);
    img.addEventListener('error', onError);
    img.src = src;
  });
}

/** Swap a loaded photo for its print-size copy; the original stays if anything goes wrong. */
async function shrink(img: HTMLImageElement, original: string, timeoutMs: number): Promise<void> {
  let small: string | null;
  try {
    small = downsampleForPrint(img);
  } catch {
    // A canvas that cannot be read back leaves the photo as it loaded.
    small = null;
  }
  if (small && !(await loadOne(img, small, timeoutMs))) await loadOne(img, original, timeoutMs);
}

/**
 * A photo that fills letters is an SVG `<image>` sliced into its box, not an
 * `<img>`. Load it through an `<img>` of its own, then point the SVG image at
 * the print-size copy, or at the original when it is not larger than needed.
 * Its box is read from its own attributes, in millimetres like the drawing's
 * viewBox: a measured one shrinks with the preview's zoom, the paper does not.
 */
async function loadSvgPhoto(node: Element, src: string, timeoutMs: number): Promise<void> {
  const probe = node.ownerDocument.createElement('img');
  let ok = false;
  for (let attempt = 0; attempt <= PRINT_IMAGES.retries && !ok; attempt++) {
    ok = await loadOne(probe, src, timeoutMs);
    if (!ok) probe.removeAttribute('src');
  }
  let small: string | null = null;
  if (ok) {
    try {
      const cssPx = (name: string) => (Number(node.getAttribute(name)) * PRINT_IMAGES.cssPpi) / 25.4;
      small = downsampleForPrint(probe, { width: cssPx('width'), height: cssPx('height'), fit: 'cover' });
    } catch {
      small = null;
    }
  }
  node.setAttribute('href', small ?? src);
}

/** What `loadPrintImages` reads off the print document, as `whenReady` does. */
interface PrintDocument {
  querySelectorAll?: (selector: string) => ArrayLike<Element>;
}

/** Resolves once every deferred photo in `doc` has loaded or been given up on. */
export async function loadPrintImages(doc: PrintDocument, options: PrintImageOptions = {}): Promise<void> {
  const concurrency = Math.max(1, options.concurrency ?? PRINT_IMAGES.concurrency);
  const timeoutMs = options.timeoutMs ?? PRINT_IMAGES.timeoutMs;
  const images = Array.from(doc.querySelectorAll?.(`img[${PRINT_SRC_ATTR}], image[${PRINT_SRC_ATTR}]`) ?? []);
  const total = images.length;
  let next = 0;
  let done = 0;

  const worker = async () => {
    while (next < images.length) {
      const node = images[next++];
      const src = node.getAttribute(PRINT_SRC_ATTR) ?? '';
      node.removeAttribute(PRINT_SRC_ATTR);
      if (node.localName === 'image') {
        await loadSvgPhoto(node, src, timeoutMs);
        done++;
        options.onProgress?.(done, total);
        continue;
      }
      const img = node as HTMLImageElement;
      for (let attempt = 0; attempt <= PRINT_IMAGES.retries; attempt++) {
        if (await loadOne(img, src, timeoutMs)) {
          await shrink(img, src, timeoutMs);
          break;
        }
        // A second request for the same URL needs the attribute to change to fire again.
        img.removeAttribute('src');
      }
      done++;
      options.onProgress?.(done, total);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, worker));
}
