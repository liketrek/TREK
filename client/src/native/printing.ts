import { notify } from '../store/notify';
import { hasNativeFeature } from './capabilities';
import { isNativeApp } from './platform';
import { TrekShell } from './trekShell';

type Translate = (key: string) => string;

const DOCUMENT_ID = 'trek-print-document';
// The print view has no app bridge or scripts. Keep the document limited to
// the same styles, images and fonts it can use in the preview.
const POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' https: data:; base-uri 'self'; form-action 'none'">`;

/**
 * Capacitor can log method arguments in debug builds. The shell reads the
 * document from an inert template instead, so no photos or backup codes
 * appear in those logs. The template holds text, never live markup.
 */
export async function printNative(documentHtml: () => string, t: Translate): Promise<void> {
  if (!hasNativeFeature('printing')) {
    notify(t('native.update.title'), 'error');
    return;
  }
  if (document.getElementById(DOCUMENT_ID)) return;
  const pending = document.createElement('template');
  pending.id = DOCUMENT_ID;
  try {
    pending.content.textContent = documentHtml().replace('<head>', '<head>' + POLICY);
    document.body.appendChild(pending);
    await TrekShell.printHtml();
  } catch {
    notify(t('common.errorTitle'), 'error');
  } finally {
    pending.remove();
  }
}

/** Snapshot the live frame: switches and the book's print-size photos change after srcdoc is set. */
export function printFrame(frame: HTMLIFrameElement, t: Translate): void {
  if (!isNativeApp()) {
    frame.contentWindow?.print();
    return;
  }
  void printNative(() => {
    const doc = frame.contentDocument;
    return doc?.body?.hasChildNodes() ? '<!doctype html>' + doc.documentElement.outerHTML : frame.srcdoc;
  }, t);
}
