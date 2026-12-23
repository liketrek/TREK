/**
 * FE-STUDIO-PRINTIMG-001 to FE-STUDIO-PRINTIMG-012
 *
 * The print view hands a book's photographs their sources a few at a time, so
 * a large journey does not ask for every original at once (#3102).
 */
import { describe, expect, it, vi } from 'vitest';

import { PRINT_SRC_ATTR } from './bookRender';
import { downsampleForPrint, loadPrintImages, printTargetSize } from './printImages';

/** A print document with `count` deferred photos. */
function printDoc(count: number): { doc: Document; imgs: HTMLImageElement[] } {
  const doc = document.implementation.createHTMLDocument('print');
  doc.body.innerHTML = Array.from(
    { length: count },
    (_, i) => `<img ${PRINT_SRC_ATTR}="/api/photos/${i}/original">`
  ).join('');
  return { doc, imgs: Array.from(doc.images) };
}

/**
 * Answers each source the loader sets, on the next tick, the way a browser fires
 * load or error. `fails` says how many times a source errors before it loads;
 * a source mapped to Infinity never answers. Tracks the most in flight at once.
 */
function answer(imgs: HTMLImageElement[], fails: Record<string, number> = {}) {
  const state = { inFlight: 0, maxInFlight: 0, requests: [] as string[] };
  for (const img of imgs) {
    Object.defineProperty(img, 'src', {
      configurable: true,
      get: () => img.getAttribute('src') ?? '',
      set: (src: string) => {
        img.setAttribute('src', src);
        state.requests.push(src);
        if (fails[src] === Infinity) return;
        state.inFlight++;
        state.maxInFlight = Math.max(state.maxInFlight, state.inFlight);
        setTimeout(() => {
          state.inFlight--;
          const left = fails[src] ?? 0;
          if (left > 0) {
            fails[src] = left - 1;
            img.dispatchEvent(new Event('error'));
          } else img.dispatchEvent(new Event('load'));
        }, 0);
      },
    });
  }
  return state;
}

/** A 2D context that reads back `alpha` for a pixel, by default a photo without transparency. */
function context(alpha: (x: number, y: number) => number = () => 255) {
  return {
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    getImageData: vi.fn((_x: number, top: number, w: number, h: number) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) data[i * 4 + 3] = alpha(i % w, top + Math.floor(i / w));
      return { data };
    }),
  };
}

/** A loaded photo whose box takes far fewer pixels than it has, and the canvas it is redrawn on. */
function largePhoto(ctx: ReturnType<typeof context>) {
  const doc = document.implementation.createHTMLDocument('print');
  const img = doc.createElement('img');
  Object.defineProperties(img, {
    naturalWidth: { value: 6000 },
    naturalHeight: { value: 4000 },
    offsetWidth: { value: 794 },
    offsetHeight: { value: 1123 },
  });
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
    toDataURL: (type: string) => `data:${type};base64,AAAA`,
  };
  vi.spyOn(doc, 'createElement').mockImplementation(() => canvas as unknown as HTMLElement);
  return { img, canvas };
}

describe('loadPrintImages', () => {
  it('FE-STUDIO-PRINTIMG-001: loads every deferred photo with no more than the limit in flight', async () => {
    const { doc, imgs } = printDoc(10);
    const state = answer(imgs);
    const progress: string[] = [];
    await loadPrintImages(doc, { concurrency: 3, onProgress: (done, total) => progress.push(`${done}/${total}`) });
    expect(state.maxInFlight).toBe(3);
    expect(imgs.every((img) => img.getAttribute('src')?.startsWith('/api/photos/'))).toBe(true);
    expect(imgs.some((img) => img.hasAttribute(PRINT_SRC_ATTR))).toBe(false);
    expect(progress[progress.length - 1]).toBe('10/10');
  });

  it('FE-STUDIO-PRINTIMG-002: asks once more for a photo that failed', async () => {
    const { doc, imgs } = printDoc(1);
    const state = answer(imgs, { '/api/photos/0/original': 1 });
    await loadPrintImages(doc);
    expect(state.requests).toEqual(['/api/photos/0/original', '/api/photos/0/original']);
    expect(imgs[0].getAttribute('src')).toBe('/api/photos/0/original');
  });

  it('FE-STUDIO-PRINTIMG-003: gives up on a photo that never answers, so the others and the button still finish', async () => {
    const { doc, imgs } = printDoc(2);
    answer(imgs, { '/api/photos/0/original': Infinity });
    const progress: number[] = [];
    await loadPrintImages(doc, { timeoutMs: 5, onProgress: (done) => progress.push(done) });
    expect(progress).toEqual([1, 2]);
    expect(imgs[1].getAttribute('src')).toBe('/api/photos/1/original');
  });

  it('FE-STUDIO-PRINTIMG-004: a book without photos is ready at once', async () => {
    const { doc } = printDoc(0);
    await expect(loadPrintImages(doc)).resolves.toBeUndefined();
  });
});

describe('printTargetSize', () => {
  // A 210 mm page is 794 CSS px wide.
  it('FE-STUDIO-PRINTIMG-005: a 24 MP photo on a full page is cut to about 300 ppi', () => {
    expect(printTargetSize(6000, 4000, 794, 529, 'cover')).toEqual({ width: 2481, height: 1654 });
  });

  it('FE-STUDIO-PRINTIMG-006: a photo that needs all its pixels is left alone', () => {
    expect(printTargetSize(1200, 800, 794, 530, 'cover')).toBeNull();
    expect(printTargetSize(0, 0, 794, 530, 'cover')).toBeNull();
    expect(printTargetSize(6000, 4000, 0, 0, 'cover')).toBeNull();
  });

  it('FE-STUDIO-PRINTIMG-007: contain scales by the smaller side', () => {
    expect(printTargetSize(6000, 4000, 400, 400, 'contain')).toEqual({ width: 1250, height: 833 });
  });
});

describe('downsampleForPrint', () => {
  it('FE-STUDIO-PRINTIMG-008: a large photo is redrawn smaller and encoded as JPEG', () => {
    const ctx = context();
    const { img, canvas } = largePhoto(ctx);
    expect(downsampleForPrint(img)).toBe('data:image/jpeg;base64,AAAA');
    expect(canvas.width).toBeLessThan(6000);
    expect(ctx.drawImage).toHaveBeenCalledExactlyOnceWith(img, 0, 0, canvas.width, canvas.height);
  });

  it('FE-STUDIO-PRINTIMG-011: a cut-out keeps its transparency as a PNG, wherever it is see-through', () => {
    const ctx = context((x, y) => (x === 3 && y === 3000 ? 0 : 255));
    const { img, canvas } = largePhoto(ctx);
    expect(downsampleForPrint(img)).toBe('data:image/png;base64,AAAA');
    // Read in strips, never the whole sheet at once.
    for (const [, , w, h] of ctx.getImageData.mock.calls) expect(w * h).toBeLessThanOrEqual(1_000_000);
    expect(ctx.getImageData.mock.calls.length).toBeGreaterThan(1);
    expect(canvas.height).toBeGreaterThan(3000);
  });

  it('FE-STUDIO-PRINTIMG-012: rounding in the resampling does not make a solid photo a PNG', () => {
    const { img } = largePhoto(context(() => 254));
    expect(downsampleForPrint(img)).toBe('data:image/jpeg;base64,AAAA');
  });

  it('FE-STUDIO-PRINTIMG-009: loadPrintImages swaps a large photo for the smaller one', async () => {
    const { doc, imgs } = printDoc(1);
    answer(imgs);
    Object.defineProperties(imgs[0], {
      naturalWidth: { value: 6000 },
      naturalHeight: { value: 4000 },
      offsetWidth: { value: 794 },
      offsetHeight: { value: 530 },
    });
    const canvas = {
      getContext: () => context(),
      toDataURL: () => 'data:image/jpeg;base64,AAAA',
    };
    vi.spyOn(doc, 'createElement').mockImplementation(() => canvas as unknown as HTMLElement);
    await loadPrintImages(doc);
    expect(imgs[0].getAttribute('src')).toBe('data:image/jpeg;base64,AAAA');
  });

  it('FE-STUDIO-PRINTIMG-010: a photo that fills letters (SVG image) is cut to its size on paper, whatever the preview zoom', async () => {
    const doc = document.implementation.createHTMLDocument('print');
    doc.body.innerHTML = `<svg width="210mm" height="105mm" viewBox="0 0 210 105"><image width="210" height="105" ${PRINT_SRC_ATTR}="/api/photos/7/original"></image></svg>`;
    const node = doc.querySelector('image') as unknown as SVGImageElement;
    // What a phone's preview pane measures: the sheet shrunk to about a quarter.
    node.getBoundingClientRect = () => ({ width: 183, height: 91 }) as DOMRect;
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => context(),
      toDataURL: () => 'data:image/jpeg;base64,AAAA',
    };
    const probe = document.createElement('img');
    Object.defineProperties(probe, {
      naturalWidth: { value: 6000 },
      naturalHeight: { value: 4000 },
    });
    Object.defineProperty(probe, 'src', {
      configurable: true,
      get: () => probe.getAttribute('src') ?? '',
      set: (src: string) => {
        probe.setAttribute('src', src);
        setTimeout(() => probe.dispatchEvent(new Event('load')), 0);
      },
    });
    const make = document.createElement.bind(document);
    vi.spyOn(doc, 'createElement').mockImplementation(() => probe);
    vi.spyOn(document, 'createElement').mockImplementation(
      (tag: string) => (tag === 'canvas' ? canvas : make(tag)) as unknown as HTMLElement
    );
    await loadPrintImages(doc);
    expect(node.getAttribute('href')).toBe('data:image/jpeg;base64,AAAA');
    expect(node.hasAttribute(PRINT_SRC_ATTR)).toBe(false);
    // 210 mm at 300 ppi.
    expect([canvas.width, canvas.height]).toEqual([2480, 1654]);
  });
});
