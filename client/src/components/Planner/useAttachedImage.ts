import { useEffect, useState } from 'react';
import { placePictureRepo } from '../../repo/placePictureRepo';

/** An attached image through the authenticated file route; null while it loads or when it cannot be read. */
export function useAttachedImage(url: string | null): string | null {
  const [loaded, setLoaded] = useState<{ url: string; src: string } | null>(null);
  useEffect(() => {
    if (!url) return undefined;
    let current = true;
    placePictureRepo
      .attachedImage(url)
      .then((src) => {
        if (current) setLoaded({ url, src });
      })
      .catch(() => {
        if (current) setLoaded(null);
      });
    return () => {
      current = false;
    };
  }, [url]);
  return (loaded && loaded.url === url && loaded.src) || null;
}
