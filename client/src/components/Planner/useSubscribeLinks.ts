import { useState } from 'react';
import { useTranslation } from '../../i18n';

/**
 * The provider links and clipboard behavior shared by both subscription dialogs.
 */
export function useSubscribeLinks(httpsUrl: string, webcalUrl: string) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<'https' | 'webcal' | null>(null);

  // Google Calendar's add-by-URL deep link. The cid must carry the webcal://
  // scheme (not https), URL-encoded, and the feed must be served over HTTPS.
  const googleUrl = `https://www.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl)}`;

  const copy = async (url: string, which: 'https' | 'webcal') => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        // Fallback for non-secure contexts (plain HTTP) where navigator.clipboard is unavailable
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(which);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      /* ignore */
    }
  };

  const manualLinks = [
    {
      label: 'Google Calendar',
      hint: t('dashboard.ics.pasteFromUrl'),
      url: httpsUrl,
      copied: copied === 'https',
      onCopy: () => void copy(httpsUrl, 'https'),
    },
    {
      label: 'Apple Calendar / Outlook',
      hint: 'webcal://',
      url: webcalUrl,
      copied: copied === 'webcal',
      onCopy: () => void copy(webcalUrl, 'webcal'),
    },
  ];
  return { googleUrl, manualLinks };
}
