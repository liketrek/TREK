/**
 * FE-PDFPREVIEW-001 to FE-PDFPREVIEW-014: the trip PDF's preview and the control
 * that saves it. An iPhone or iPad ignores print() in the Home Screen app, so
 * there the preview hands the export to Safari instead of offering a button that
 * does nothing.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  COORDINATES_KEY,
  DETAILS_KEY,
  LARGE_TEXT_KEY,
  OVERVIEW_KEY,
  PAGE_BREAK_KEY,
  PHOTOS_KEY,
  openPdfPreview,
  type PdfPreviewOptions,
} from './pdfPreview';

const tr = (key: string) => key;

const shell = vi.hoisted(() => ({
  native: vi.fn(() => false),
  hasFeature: vi.fn((name: string) => name === 'printing'),
  printHtml: vi.fn<() => Promise<void>>(),
  notify: vi.fn(),
}));
vi.mock('../../store/notify', () => ({ notify: shell.notify }));
vi.mock('../../native/platform', () => ({ isNativeApp: shell.native }));
vi.mock('../../native/capabilities', () => ({ hasNativeFeature: shell.hasFeature }));
vi.mock('../../native/trekShell', () => ({ TrekShell: { printHtml: shell.printHtml } }));

function open(overrides: Partial<PdfPreviewOptions> = {}) {
  openPdfPreview({
    html: '<html><body>plan</body></html>',
    title: 'Lisbon',
    tripId: 9,
    tr,
    breaksPerDay: true,
    showTransportNotes: true,
    hasTransportNotes: false,
    largeText: false,
    photos: true,
    overview: true,
    coordinates: true,
    details: true,
    ...overrides,
  });
}

function standalone(value: boolean) {
  Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => value });
}

afterEach(() => {
  shell.native.mockReset();
  shell.hasFeature.mockReset();
  shell.printHtml.mockReset();
  shell.notify.mockReset();
  document.getElementById('pdf-preview-overlay')?.remove();
  delete (navigator as unknown as Record<string, unknown>).standalone;
  localStorage.clear();
});

describe('openPdfPreview', () => {
  it('FE-PDFPREVIEW-001: a browser gets the print button, and it prints the frame', () => {
    open();
    expect(document.getElementById('pdf-safari-link')).toBeNull();
    expect(document.getElementById('pdf-safari-hint')).toBeNull();

    const iframe = document.querySelector<HTMLIFrameElement>('#pdf-preview-overlay iframe');
    const print = vi.fn();
    Object.defineProperty(iframe, 'contentWindow', { value: { print }, configurable: true });
    const button = document.getElementById('pdf-print-btn');
    expect(button?.textContent).toBe('pdf.saveAsPdf');
    button?.click();
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('FE-PDFPREVIEW-002: the iOS Home Screen app gets a Safari link to the trip export and says why', () => {
    standalone(true);
    open();
    expect(document.getElementById('pdf-print-btn')).toBeNull();

    const link = document.getElementById('pdf-safari-link') as HTMLAnchorElement;
    expect(link.textContent).toBe('pdf.openInSafari');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener');
    const url = new URL(link.href);
    expect(url.pathname).toBe('/trips/9');
    expect(url.searchParams.get('export')).toBe('pdf');
    expect(document.getElementById('pdf-safari-hint')?.textContent).toBe('pdf.safariHint');
  });

  it('FE-PDFPREVIEW-003: without a trip to hand over, the preview keeps the print button', () => {
    standalone(true);
    open({ tripId: undefined });
    expect(document.getElementById('pdf-print-btn')).not.toBeNull();
    expect(document.getElementById('pdf-safari-link')).toBeNull();
  });

  it('FE-PDFPREVIEW-004: the title is escaped and the close button removes the preview', () => {
    open({ title: '<b>Lisbon</b>' });
    const overlay = document.getElementById('pdf-preview-overlay');
    expect(overlay?.querySelector('b')).toBeNull();
    expect(overlay?.textContent).toContain('<b>Lisbon</b>');
    document.getElementById('pdf-close-btn')?.click();
    expect(document.getElementById('pdf-preview-overlay')).toBeNull();
  });

  it('FE-PDFPREVIEW-005: the page-break switch flips and remembers the choice', () => {
    open();
    const toggle = document.getElementById('pdf-daybreak-toggle');
    expect(toggle?.getAttribute('aria-checked')).toBe('true');
    toggle?.click();
    expect(toggle?.getAttribute('aria-checked')).toBe('false');
    expect(localStorage.getItem(PAGE_BREAK_KEY)).not.toBeNull();
  });

  it('FE-PDFPREVIEW-006: the large-text switch starts as given, flips, and remembers the choice', () => {
    open();
    const toggle = document.getElementById('pdf-large-text-toggle');
    expect(toggle?.getAttribute('aria-label')).toBe('pdf.largeText');
    expect(toggle?.getAttribute('aria-checked')).toBe('false');
    toggle?.click();
    expect(toggle?.getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem(LARGE_TEXT_KEY)).toBe('1');
    toggle?.click();
    expect(localStorage.getItem(LARGE_TEXT_KEY)).toBe('0');
  });

  it('FE-PDFPREVIEW-007: each label stays with its switch, so a narrow header wraps between them', () => {
    open({ largeText: true, hasTransportNotes: true });
    for (const id of ['pdf-transport-notes-toggle', 'pdf-daybreak-toggle', 'pdf-large-text-toggle']) {
      const toggle = document.getElementById(id);
      const unit = toggle?.parentElement;
      expect(unit?.querySelector(`label[for="${id}"]`)).not.toBeNull();
      expect(unit?.style.whiteSpace).toBe('nowrap');
    }
    expect(document.getElementById('pdf-large-text-toggle')?.getAttribute('aria-checked')).toBe('true');
  });

  it('FE-PDFPREVIEW-008: the switches sit in a row of their own under the title and the actions', () => {
    open({ hasTransportNotes: true });
    const row = document.getElementById('pdf-settings-row');
    const ids = [...(row?.querySelectorAll('[role="switch"]') ?? [])].map((toggle) => toggle.id);
    expect(ids).toEqual([
      'pdf-daybreak-toggle',
      'pdf-large-text-toggle',
      'pdf-overview-toggle',
      'pdf-photos-toggle',
      'pdf-coordinates-toggle',
      'pdf-details-toggle',
      'pdf-transport-notes-toggle',
    ]);
    // The header keeps only the title and its two actions.
    expect(row?.previousElementSibling?.querySelector('[role="switch"]')).toBeNull();
    expect(row?.previousElementSibling?.querySelector('#pdf-print-btn')).not.toBeNull();
  });

  it.each([
    ['pdf-overview-toggle', OVERVIEW_KEY, 'pdf-no-overview'],
    ['pdf-photos-toggle', PHOTOS_KEY, 'pdf-no-photos'],
    ['pdf-coordinates-toggle', COORDINATES_KEY, 'pdf-no-coords'],
    ['pdf-details-toggle', DETAILS_KEY, 'pdf-no-details'],
  ])('FE-PDFPREVIEW-009: %s hides its part of the open document at once and is remembered', (id, key, hidden) => {
    open();
    const toggle = document.getElementById(id);
    const body = document.querySelector<HTMLIFrameElement>('#pdf-preview-overlay iframe')?.contentDocument?.body;
    expect(toggle?.getAttribute('aria-checked')).toBe('true');

    toggle?.click();
    expect(toggle?.getAttribute('aria-checked')).toBe('false');
    expect(localStorage.getItem(key)).toBe('0');
    if (body) expect(body.classList.contains(hidden)).toBe(true);

    toggle?.click();
    expect(localStorage.getItem(key)).toBe('1');
    if (body) expect(body.classList.contains(hidden)).toBe(false);
  });
  it('FE-PDFPREVIEW-010: the card fits the visible viewport on a phone, so the header stays in reach (#3452)', () => {
    open();
    const overlay = document.getElementById('pdf-preview-overlay');
    const card = overlay?.firstElementChild as HTMLElement | null;
    // A phone's vh is the viewport without its address bar; the card has to stay inside the overlay,
    // which only covers what is visible, and an overflow must never push the header up out of view.
    expect(card?.style.maxHeight).toBe('100%');
    expect(card?.style.height).toBe('95dvh');
    expect(overlay?.style.alignItems).toBe('safe center');
  });

  it('FE-PDFPREVIEW-011: the app sends the current preview to the system printer (#3453)', async () => {
    shell.native.mockReturnValue(true);
    let html: string | undefined;
    shell.printHtml.mockImplementation(() => {
      html = document.querySelector<HTMLTemplateElement>('#trek-print-document')?.content.textContent ?? '';
      return Promise.resolve();
    });
    open();
    const frame = document.querySelector<HTMLIFrameElement>('#pdf-preview-overlay iframe');
    const doc = document.implementation.createHTMLDocument();
    doc.body.textContent = 'plan';
    const print = vi.fn();
    Object.defineProperty(frame, 'contentWindow', { value: { print }, configurable: true });
    Object.defineProperty(frame, 'contentDocument', { value: doc, configurable: true });
    document.getElementById('pdf-photos-toggle')?.click();
    document.getElementById('pdf-print-btn')?.click();
    await vi.waitFor(() => expect(shell.printHtml).toHaveBeenCalledOnce());
    expect(document.getElementById('trek-print-document')).toBeNull();
    expect(html).toContain('Content-Security-Policy');
    expect(html).toContain('<body class="pdf-no-photos">plan</body>');
    expect(html).not.toContain('pdf-settings-row');
    expect(print).not.toHaveBeenCalled();
  });

  it('FE-PDFPREVIEW-012: an old app asks for an update instead of silently ignoring Save (#3453)', async () => {
    shell.native.mockReturnValue(true);
    shell.hasFeature.mockReturnValue(false);
    open();
    document.getElementById('pdf-print-btn')?.click();
    await vi.waitFor(() => expect(shell.notify).toHaveBeenCalledWith('native.update.title', 'error'));
    expect(shell.printHtml).not.toHaveBeenCalled();
  });

  it('FE-PDFPREVIEW-013: an app reports a failed print job and keeps the preview for a retry (#3453)', async () => {
    shell.native.mockReturnValue(true);
    shell.printHtml.mockRejectedValueOnce(new Error('Printer unavailable')).mockResolvedValueOnce(undefined);
    open();
    const button = document.getElementById('pdf-print-btn');
    button?.click();
    await vi.waitFor(() => expect(shell.notify).toHaveBeenCalledWith('common.errorTitle', 'error'));
    button?.click();
    await vi.waitFor(() => expect(shell.printHtml).toHaveBeenCalledTimes(2));
  });

  it('FE-PDFPREVIEW-014: the native shell takes precedence over the standalone flag (#3453)', () => {
    shell.native.mockReturnValue(true);
    standalone(true);
    open();
    expect(document.getElementById('pdf-print-btn')).not.toBeNull();
    expect(document.getElementById('pdf-safari-link')).toBeNull();
  });
});
