import { useEffect, useRef, useState } from 'react';
import { atlasBucketRepo, type AtlasLocation } from '../../repo/atlasBucketRepo';

export interface GlobePlaceHit {
  name: string;
  address: string | null;
  lat: number;
  lng: number;
}

const MIN_CHARS = 3;
const DEBOUNCE_MS = 350;
const MAX_HITS = 5;

/**
 * Places for the globe's search (#1115), as the classic Atlas had them: from
 * three characters on, a debounced geocoder lookup. The answer is kept with
 * the query it answers, so what shows (and whether it is still loading) is
 * derived, and a slow answer for an older query never shows for a newer one.
 */
export function useGlobePlaceSearch(query: string, lang: string) {
  const [answer, setAnswer] = useState<{ q: string; hits: GlobePlaceHit[] }>({ q: '', hits: [] });
  const seq = useRef(0);
  const q = query.trim();
  const asking = q.length >= MIN_CHARS;

  useEffect(() => {
    const mine = ++seq.current;
    if (!asking) return;
    const timer = window.setTimeout(() => {
      atlasBucketRepo
        .searchPlaces(q, lang)
        .then((places) => {
          if (mine !== seq.current) return;
          const out: GlobePlaceHit[] = [];
          for (const p of places) {
            if (typeof p.lat !== 'number' || typeof p.lng !== 'number') continue;
            out.push({ name: p.name || q, address: p.address || null, lat: p.lat, lng: p.lng });
            if (out.length === MAX_HITS) break;
          }
          setAnswer({ q, hits: out });
        })
        .catch(() => {
          // A failed lookup answers with no places; the search box itself stays usable.
          if (mine === seq.current) setAnswer({ q, hits: [] });
        });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [q, asking, lang]);

  const current = asking && answer.q === q;
  return { placeHits: current ? answer.hits : [], placesLoading: asking && !current };
}

/** Where a picked place lies; null when the lookup fails (the globe has already moved there). */
export async function locatePlace(hit: GlobePlaceHit): Promise<AtlasLocation | null> {
  try {
    return await atlasBucketRepo.locate(hit.lat, hit.lng);
  } catch {
    return null;
  }
}
