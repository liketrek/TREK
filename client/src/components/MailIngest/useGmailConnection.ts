import type { gmailStatusSchema } from '@trek/shared';
import { useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { isNativeApp } from '../../native/platform';
import { APP_URL_SCHEME, TrekShell } from '../../native/trekShell';
import { mailIngestRepo } from '../../repo/mailIngestRepo';

export function useGmailConnection() {
  const [status, setStatus] = useState<z.infer<typeof gmailStatusSchema> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const live = useRef(false);
  const pending = useRef(false);
  const initialStatus = useRef<Promise<z.infer<typeof gmailStatusSchema>> | null>(null);

  useEffect(() => {
    live.current = true;
    let cancelled = false;
    if (initialStatus.current === null) {
      const fragment = window.location.hash;
      const completion = fragment.startsWith('#gmail?');
      if (completion) window.history.replaceState(null, '', window.location.pathname + window.location.search);
      initialStatus.current = completion
        ? mailIngestRepo.gmailComplete(new URLSearchParams(fragment.slice(7)))
        : mailIngestRepo.gmailStatus();
    }
    initialStatus.current
      .then((value) => {
        if (!cancelled) setStatus(value);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
      live.current = false;
    };
  }, []);

  const act = async (action: 'connect' | 'scan' | 'disconnect') => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      if (action === 'connect') {
        const native = isNativeApp();
        const result = await mailIngestRepo.gmailConnect(native);
        if (!live.current) return;
        if (native) {
          const returned = await TrekShell.authenticate({ url: result.url, callbackScheme: APP_URL_SCHEME });
          const callback = new URL(returned.url);
          if (callback.protocol !== `${APP_URL_SCHEME}:` || callback.hostname !== 'gmail') {
            throw new Error('Unexpected Gmail callback');
          }
          const value = await mailIngestRepo.gmailComplete(callback.searchParams);
          if (live.current) setStatus(value);
        } else window.location.assign(result.url);
      } else {
        const result = await (action === 'scan' ? mailIngestRepo.gmailScan() : mailIngestRepo.gmailDisconnect());
        if (live.current) setStatus(result);
      }
    } catch (failure) {
      if (live.current && (failure as { code?: string })?.code !== 'CANCELLED') setError(true);
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };

  return { status, busy, error, act };
}
