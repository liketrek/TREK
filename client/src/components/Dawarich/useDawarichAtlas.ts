import type { DawarichAtlasSuggestions, DawarichBucketScan } from '@trek/shared';
import { DAWARICH_BUCKET_MATCH_MIN_MINUTES, DAWARICH_BUCKET_MATCH_RADIUS_M } from '@trek/shared';
import { useState } from 'react';
import { useTranslation } from '../../i18n';
import { DawarichOfflineError, dawarichRepo } from '../../repo/dawarichRepo';
import { isEffectivelyOffline } from '../../sync/networkMode';
import { useToast } from '../shared/Toast';
import { countryWindow, newCountries, orderedMatches } from './dawarichAtlasModel';

export type DawarichAtlasTab = 'wishes' | 'countries';

/**
 * What to tell the reader when a question could not be asked. Being offline is
 * not an error the server reported (nothing was sent), and "something went
 * wrong" for a plane journey sends somebody looking for a bug in Dawarich.
 */
export function dawarichFailureText(err: unknown, t: (key: string) => string): string {
  if (err instanceof DawarichOfflineError) return t('dawarich.error.offline');
  const data = (err as { response?: { data?: { error?: unknown } } })?.response?.data;
  return typeof data?.error === 'string' ? data.error : t('dawarich.error.unknown');
}

function toggled<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

/**
 * The two questions Dawarich answers for the Atlas, "which wishes did I reach?"
 * and "which countries was I in?", with one selection model and one confirm:
 * the state behind the Atlas dialog and the Atlas hub's Dawarich tab alike.
 * Nothing runs on its own; the Atlas is curated, so every write is confirmed.
 */
export function useDawarichAtlas({
  initialTab = 'wishes',
  onChanged,
}: { initialTab?: DawarichAtlasTab; onChanged?: () => void } = {}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [tab, setTab] = useState<DawarichAtlasTab>(initialTab);
  const [scan, setScan] = useState<DawarichBucketScan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [countries, setCountries] = useState<DawarichAtlasSuggestions | null>(null);
  const [loadingCountries, setLoadingCountries] = useState(false);
  const [pickedCountries, setPickedCountries] = useState<Set<string>>(new Set());
  // One write at a time: a second press would send the same confirmation twice.
  const [writing, setWriting] = useState(false);

  const matches = orderedMatches(scan?.matches ?? []);
  const openMatches = matches.filter((match) => !match.alreadyVisited);
  const offered = newCountries(countries?.countries ?? []);

  const runScan = async (): Promise<void> => {
    setScanning(true);
    try {
      const result = await dawarichRepo.bucketScan();
      setScan(result);
      // Everything with a match starts selected: the common case is "yes, all of those".
      setPicked(new Set(result.matches.filter((m) => m.match && !m.alreadyVisited).map((m) => m.itemId)));
    } catch (err) {
      toast.error(dawarichFailureText(err, t));
    } finally {
      setScanning(false);
    }
  };

  const loadCountries = async (): Promise<void> => {
    setLoadingCountries(true);
    try {
      const { from, to } = countryWindow(new Date());
      const result = await dawarichRepo.atlasSuggestions(from, to);
      setCountries(result);
      setPickedCountries(new Set(newCountries(result.countries).map((c) => c.countryCode)));
    } catch (err) {
      toast.error(dawarichFailureText(err, t));
    } finally {
      setLoadingCountries(false);
    }
  };

  const confirmWishes = async (): Promise<void> => {
    if (picked.size === 0 || writing) return;
    // Writes are online-only: firing one into a dead connection would hang to a
    // timeout and then report a server error for something the server never saw.
    if (isEffectivelyOffline()) {
      toast.error(t('dawarich.error.offline'));
      return;
    }
    setWriting(true);
    try {
      // Ticked off on the day each wish was reached, one request per day.
      const byDate = new Map<string, number[]>();
      for (const m of matches) {
        if (!picked.has(m.itemId) || !m.match) continue;
        const ids = byDate.get(m.match.at);
        if (ids) ids.push(m.itemId);
        else byDate.set(m.match.at, [m.itemId]);
      }
      const results = await Promise.all([...byDate].map(([at, ids]) => dawarichRepo.confirmBucketVisits(ids, at)));
      toast.success(t('dawarich.bucket.confirmed', { count: results.reduce((sum, r) => sum + r.updated, 0) }));
      setScan((prev) =>
        prev === null
          ? prev
          : { ...prev, matches: prev.matches.map((m) => (picked.has(m.itemId) ? { ...m, alreadyVisited: true } : m)) }
      );
      setPicked(new Set());
      onChanged?.();
    } catch (err) {
      toast.error(dawarichFailureText(err, t));
    } finally {
      setWriting(false);
    }
  };

  const confirmCountries = async (): Promise<void> => {
    if (pickedCountries.size === 0 || writing) return;
    if (isEffectivelyOffline()) {
      toast.error(t('dawarich.error.offline'));
      return;
    }
    setWriting(true);
    try {
      const result = await dawarichRepo.acceptAtlasCountries([...pickedCountries]);
      toast.success(t('dawarich.atlas.accepted', { count: result.marked }));
      setCountries((prev) =>
        prev === null
          ? prev
          : {
              ...prev,
              countries: prev.countries.map((c) =>
                pickedCountries.has(c.countryCode) ? { ...c, alreadyVisited: true } : c
              ),
            }
      );
      setPickedCountries(new Set());
      onChanged?.();
    } catch (err) {
      toast.error(dawarichFailureText(err, t));
    } finally {
      setWriting(false);
    }
  };

  const busy = tab === 'wishes' ? scanning : loadingCountries;
  const loaded = tab === 'wishes' ? scan !== null : countries !== null;
  const selected = tab === 'wishes' ? picked.size : pickedCountries.size;
  // Nothing found means nothing to confirm; the empty state says so in a sentence.
  const anything = tab === 'wishes' ? matches.length > 0 : offered.length > 0;

  return {
    tab,
    setTab,
    scan,
    scanning,
    picked,
    togglePicked: (id: number) => setPicked((prev) => toggled(prev, id)),
    countries,
    loadingCountries,
    pickedCountries,
    togglePickedCountry: (code: string) => setPickedCountries((prev) => toggled(prev, code)),
    writing,
    matches,
    openMatches,
    offered,
    runScan,
    loadCountries,
    confirmWishes,
    confirmCountries,
    /** Ask the open tab's question (again). */
    run: () => void (tab === 'wishes' ? runScan() : loadCountries()),
    /** Confirm the open tab's selection. */
    confirm: () => void (tab === 'wishes' ? confirmWishes() : confirmCountries()),
    busy,
    loaded,
    selected,
    anything,
  };
}

export type DawarichAtlasState = ReturnType<typeof useDawarichAtlas>;

/** What Dawarich offers for one question, built once for the desktop tab; the phone builds its own rows. */
export function dawarichNotes(
  d: DawarichAtlasState,
  t: (key: string, params?: Record<string, string | number>) => string
): string[] {
  if (d.tab === 'wishes') {
    return [
      d.scan && d.scan.skippedWithoutCoordinates > 0
        ? t('dawarich.bucket.skipped', { count: d.scan.skippedWithoutCoordinates })
        : null,
      d.scan?.truncated ? t('dawarich.bucket.truncated') : null,
      t('dawarich.bucket.rule', { meters: DAWARICH_BUCKET_MATCH_RADIUS_M, count: DAWARICH_BUCKET_MATCH_MIN_MINUTES }),
    ].filter((n): n is string => !!n);
  }
  return [
    d.countries && d.countries.unresolved.length > 0
      ? t('dawarich.atlas.unresolved', { names: d.countries.unresolved.join(', ') })
      : null,
    d.countries ? t('dawarich.atlas.window') : null,
  ].filter((n): n is string => !!n);
}
