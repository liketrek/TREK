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
 * three characters on, a debounced geocoder lookup; a slow answer for an older
 * query never overwrites a newer one.
 */
export function useGlobePlaceSearch(query: string, lang: string) {
  const [hits, setHits] = useState<GlobePlaceHit[]>([]);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const q = query.trim();
    const mine = ++seq.current;
    if (q.length < MIN_CHARS) {
      setHits([]);
      setLoading(false);
      return;
    }
    setLoading(true);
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
          setHits(out);
        })
        .catch(() => {
          if (mine === seq.current) setHits([]);
        })
        .finally(() => {
          if (mine === seq.current) setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query, lang]);

  return { placeHits: hits, placesLoading: loading };
}

/** Where a picked place lies; null when the lookup fails (the globe has already moved there). */
export async function locatePlace(hit: GlobePlaceHit): Promise<AtlasLocation | null> {
  try {
    return await atlasBucketRepo.locate(hit.lat, hit.lng);
  } catch {
    return null;
  }
}
