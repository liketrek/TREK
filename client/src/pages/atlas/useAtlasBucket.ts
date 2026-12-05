import { useCallback, useState } from 'react';
import { useToast } from '../../components/shared/Toast';
import { atlasBucketRepo, type BucketPlaceHit } from '../../repo/atlasBucketRepo';
import { atlasRepo } from '../../repo/atlasRepo';
import { getApiErrorMessage, type TranslationFn } from '../../types';
import { findBucketDuplicate, isBucketDuplicateError, type BucketItem } from './atlasModel';

interface BucketForm {
  name: string;
  notes: string;
  lat: string;
  lng: string;
  target_date: string;
  /** The picked place's address, shown in the form only. */
  address?: string;
}

const EMPTY_FORM: BucketForm = { name: '', notes: '', lat: '', lng: '', target_date: '' };

/** A wish's target: a month of a year, or a year alone; nothing without a year. */
function bucketTarget(month: number, year: number): string | null {
  if (year <= 0) return null;
  return month > 0 ? `${year}-${String(month).padStart(2, '0')}` : String(year);
}

/**
 * The bucket list of the Atlas: the items, the add form with its place search
 * and target month, deleting, and undoing a wish a Dawarich recording ticked
 * off. Shared by the classic Atlas, its phone sheet and the globe.
 */
export function useAtlasBucket({ t, placeLang }: { t: TranslationFn; placeLang: string }) {
  const toast = useToast();
  const [bucketList, setBucketList] = useState<BucketItem[]>([]);
  const [showBucketAdd, setShowBucketAdd] = useState(false);
  const [bucketForm, setBucketForm] = useState<BucketForm>(EMPTY_FORM);
  const [bucketSearch, setBucketSearch] = useState('');
  const [bucketSearchResults, setBucketSearchResults] = useState<BucketPlaceHit[]>([]);
  const [bucketSearching, setBucketSearching] = useState(false);
  const [bucketPoiMonth, setBucketPoiMonth] = useState(0);
  const [bucketPoiYear, setBucketPoiYear] = useState(0);

  /**
   * Undo a wish that a recording ticked off. The row is kept; only the visit is
   * cleared, since the wishlist is the one list here somebody curates by hand.
   */
  const handleClearBucketVisit = useCallback(
    async (itemId: number) => {
      try {
        await atlasBucketRepo.clearVisit(itemId);
        setBucketList((prev) =>
          prev.map((item) => (item.id === itemId ? { ...item, visited_at: null, visited_source: null } : item))
        );
      } catch (err) {
        toast.error(getApiErrorMessage(err, t('common.error')));
      }
    },
    [t, toast]
  );

  const handleAddBucketItem = async (): Promise<void> => {
    if (!bucketForm.name.trim()) return;
    const hasCoords = !!(bucketForm.lat && bucketForm.lng);
    const lat = hasCoords ? Number.parseFloat(bucketForm.lat) : null;
    const lng = hasCoords ? Number.parseFloat(bucketForm.lng) : null;
    // The month and year as they are now; a date stored when a place was picked
    // would go stale once the user changes the month afterwards.
    const targetDate = bucketTarget(bucketPoiMonth, bucketPoiYear) ?? (bucketForm.target_date || null);
    // #1898: this form never sends a country code, so the entry it would create is
    // identified by name, date and coordinates alone. Keep the form filled so the
    // user can just pick another date.
    if (
      findBucketDuplicate(bucketList, { name: bucketForm.name, country_code: null, target_date: targetDate, lat, lng })
    ) {
      toast.error(t('atlas.bucketDuplicate'));
      return;
    }
    try {
      const data: Record<string, unknown> = { name: bucketForm.name.trim() };
      if (bucketForm.notes.trim()) data.notes = bucketForm.notes.trim();
      if (hasCoords) {
        data.lat = lat;
        data.lng = lng;
      }
      if (targetDate) data.target_date = targetDate;
      const item = await atlasRepo.addBucketItem(data);
      setBucketList((prev) => [item as BucketItem, ...prev]);
      setBucketForm(EMPTY_FORM);
      setBucketSearch('');
      setBucketSearchResults([]);
      setBucketPoiMonth(0);
      setBucketPoiYear(0);
      setShowBucketAdd(false);
    } catch (err) {
      // The 409 used to vanish into a silent catch, leaving the button looking broken.
      toast.error(
        isBucketDuplicateError(err) ? t('atlas.bucketDuplicate') : getApiErrorMessage(err, t('common.error'))
      );
    }
  };

  const handleDeleteBucketItem = async (id: number): Promise<void> => {
    try {
      await atlasRepo.deleteBucketItem(id);
      setBucketList((prev) => prev.filter((i) => i.id !== id));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')));
    }
  };

  const handleBucketPoiSearch = async () => {
    if (!bucketSearch.trim()) return;
    setBucketSearching(true);
    try {
      setBucketSearchResults(await atlasBucketRepo.searchPlaces(bucketSearch, placeLang));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')));
    } finally {
      setBucketSearching(false);
    }
  };

  /** Takes a searched place into the form; notes typed so far stay. */
  const handleSelectBucketPoi = (result: { name?: string; lat?: number; lng?: number; address?: string | null }) => {
    setBucketForm((prev) => ({
      name: result.name || bucketSearch,
      notes: prev.notes,
      lat: String(result.lat ?? ''),
      lng: String(result.lng ?? ''),
      target_date: '',
      address: result.address ?? undefined,
    }));
    setBucketSearchResults([]);
    setBucketSearch('');
  };

  /** Clears the add form and closes it. */
  const resetBucketAdd = useCallback(() => {
    setBucketForm(EMPTY_FORM);
    setBucketSearch('');
    setBucketSearchResults([]);
    setBucketPoiMonth(0);
    setBucketPoiYear(0);
    setShowBucketAdd(false);
  }, []);

  return {
    bucketList,
    setBucketList,
    showBucketAdd,
    setShowBucketAdd,
    bucketForm,
    setBucketForm,
    bucketSearch,
    setBucketSearch,
    bucketSearchResults,
    setBucketSearchResults,
    bucketSearching,
    bucketPoiMonth,
    setBucketPoiMonth,
    bucketPoiYear,
    setBucketPoiYear,
    handleClearBucketVisit,
    handleAddBucketItem,
    handleDeleteBucketItem,
    handleBucketPoiSearch,
    handleSelectBucketPoi,
    resetBucketAdd,
  };
}
