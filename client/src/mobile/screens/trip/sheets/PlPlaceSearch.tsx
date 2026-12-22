import { ArrowRight, ChevronRight, Loader2, RotateCcw, Search } from 'lucide-react'
import { useEffect, useEffectEvent, useRef } from 'react'
import { offersGoogleRetry } from '../../../../utils/placeSource'
import { textMatchesSearch } from '../../../../utils/placeSearch'
import { usePlaceSearch, type MapsPlace } from '../../../../components/Planner/usePlaceSearch'
import type { Place } from '../../../../types'
import { AMOUNT_FIELD_CLS } from './PlSheetChrome'
import type { TripPlanner } from '../MTripShell'

/** Fields a search pick can contribute to the place form. */
export interface PlSearchPick {
  name?: string
  address?: string
  lat?: string
  lng?: string
  google_place_id?: string
  google_ftid?: string
  osm_id?: string
  amap_poi_id?: string
  website?: string
  phone?: string
  /**
   * The full record the pick came from. mergeResult ignores unknown keys, so
   * this rides along for free, and the details block hands it to the server so
   * the enrichment call can skip its own details lookup — one fewer provider
   * round trip on a phone network.
   */
  details?: MapsPlace
}

/** The same mark the desktop form shows, in the sheet's own tokens. */
function SourceMark({ label }: { label: string | null }) {
  if (!label) return null
  return (
    <span className="shrink-0 rounded-md border border-[color:var(--m-rowbr)] px-1.5 py-0.5 font-geist text-[0.5625rem] font-medium text-m-muted">
      {label}
    </span>
  )
}

interface PlPlaceSearchProps {
  planner: TripPlanner
  /** Search bias derived from the trip's existing places (trip centre). */
  locationBias?: { low: { lat: number; lng: number }; high: { lat: number; lng: number } }
  onPick: (pick: PlSearchPick) => void
  /**
   * A suggestion was tapped: only its name goes into the form while its place is
   * looked up, as on the desktop. Handing it over as a pick would clear every
   * field the previous pick filled, and a failed lookup would leave them empty.
   */
  onSuggestionName: (name: string) => void
  /** True while a suggestion's details are being resolved (name spinner). */
  onResolvingChange?: (resolving: boolean) => void
  /** A query the field starts with and runs once, such as a shared map link (#2582). */
  initialQuery?: string
  /** The starting query was sent, so whoever held it can let it go. */
  onInitialQueryRun?: () => void
  tripPlaces?: { options: Place[]; onSelect: (id: number) => void; disabled?: boolean }
}

function placeToPick(place: MapsPlace): PlSearchPick {
  const s = (v: unknown) => (v == null ? undefined : String(v))
  return {
    name: s(place.name),
    address: s(place.address),
    lat: s(place.lat),
    lng: s(place.lng),
    google_place_id: s(place.google_place_id),
    google_ftid: s(place.google_ftid),
    osm_id: s(place.osm_id),
    amap_poi_id: s(place.amap_poi_id),
    website: s(place.website),
    phone: s(place.phone),
    details: place,
  }
}

/**
 * Search row of the place form: Google/OSM text search biased on the trip
 * centre, autocomplete dropdown, plus Google-Maps-URL and "lat, lng" paste
 * detection — the mobile counterpart of PlaceFormModal's search block, on the
 * same search logic (usePlaceSearch).
 */
const RESULT_LIST = 'divide-y divide-m-rowbr rounded-[14px] border border-m-rowbr bg-m-sheetop'
const RESULT_ROW = 'flex min-h-11 w-full items-center gap-2 px-3 py-2 text-start active:bg-m-ic'

export default function PlPlaceSearch({ planner, locationBias, onPick, onSuggestionName, onResolvingChange, initialQuery, onInitialQueryRun, tripPlaces }: PlPlaceSearchProps) {
  const { t, toast } = planner
  const {
    query, setQuery, results, suggestions, setSuggestions, acSource, searchSource, searching, googleAnswers,
    sourceLabel, runSearch: handleSearch, pickPlace: applyPlace, selectSuggestion: handleSelectSuggestion,
  } = usePlaceSearch({
    variant: 'sheet',
    locationBias,
    t,
    toast,
    onPlace: place => onPick(placeToPick(place)),
    onSuggestionName,
    onMapLink: resolved => onPick({
      name: resolved.name || undefined,
      address: resolved.address || undefined,
      lat: String(resolved.lat),
      lng: String(resolved.lng),
      google_ftid: resolved.google_ftid || undefined,
    }),
    onCoordinates: (lat, lng) => onPick({ lat, lng }),
    onResolvingChange,
    initialQuery,
  })

  // A map link shared to the app (#2582) is looked up as soon as the sheet opens,
  // as if it had been pasted and searched. The sheet may be open already, its
  // field holding something else, so the link itself is what is searched.
  const runInitial = useEffectEvent((link: string) => {
    setQuery(link)
    void handleSearch(undefined, link)
    onInitialQueryRun?.()
  })
  useEffect(() => {
    if (initialQuery) runInitial(initialQuery)
  }, [initialQuery])

  // A tap can blur the field before its click reaches the suggestion, so the list
  // closes a moment later instead of under the finger (#3472).
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
  }, [])

  const tripMatches = query.trim().length >= 2
    ? tripPlaces?.options.filter(place => textMatchesSearch([place.name, place.address], query)).slice(0, 4)
    : undefined

  return (
    <div onBlur={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
      closeTimerRef.current = setTimeout(() => setSuggestions([]), 150)
    }}>
      <div className={`${AMOUNT_FIELD_CLS} pe-1.5`}>
        <Search size={16} strokeWidth={2} className="shrink-0 text-m-muted" aria-hidden />
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void handleSearch()
            }
          }}
          enterKeyHint="search"
          placeholder={t('places.mapsSearchPlaceholder')}
          aria-label={t('places.mapsSearchPlaceholder')}
          className="min-w-0 flex-1 bg-transparent text-control font-medium text-m-ink outline-none placeholder:text-m-muted"
        />
        <button
          type="button"
          onClick={() => handleSearch()}
          disabled={searching}
          aria-label={t('common.search')}
          className="m-round-control grid size-8 shrink-0 place-items-center rounded-full bg-m-sheetop text-m-ink disabled:opacity-60"
        >
          {searching ? <Loader2 size={16} strokeWidth={2.2} className="animate-spin" /> : <ArrowRight size={16} strokeWidth={2.2} className="rtl:rotate-180" />}
        </button>
      </div>

      {tripPlaces && tripMatches && tripMatches.length > 0 && (
        <section className="mt-2" aria-label={t('collections.picker.title')}>
          <div className="mb-1 px-2 text-caption font-medium text-m-muted">{t('collections.picker.title')}</div>
          <div className={RESULT_LIST}>
            {tripMatches.map(place => (
              <button
                key={place.id}
                type="button"
                data-no-press
                disabled={tripPlaces.disabled}
                onPointerDown={event => event.preventDefault()}
                onClick={() => tripPlaces.onSelect(place.id)}
                className={RESULT_ROW}
              >
                <ResultName name={place.name} address={place.address} />
                <ChevronRight size={14} className="shrink-0 text-m-muted rtl:rotate-180" aria-hidden />
              </button>
            ))}
          </div>
        </section>
      )}

      {suggestions.length > 0 && (
        <div className={`mt-2 max-h-52 overflow-y-auto ${RESULT_LIST}`}>
          {suggestions.map(s => (
            <button
              key={s.placeId}
              type="button"
              data-no-press
              onPointerDown={e => e.preventDefault()}
              onClick={() => handleSelectSuggestion(s)}
              className={RESULT_ROW}
            >
              <ResultName name={s.mainText} address={s.secondaryText} />
              <SourceMark label={sourceLabel(s, acSource)} />
            </button>
          ))}
        </div>
      )}

      {results.length > 0 && (
        <div className={`mt-2 max-h-52 overflow-y-auto ${RESULT_LIST}`}>
          {results.map((result, idx) => (
            <button
              key={idx}
              type="button"
              data-no-press
              onClick={() => applyPlace(result, { mode: 'search', rank: idx, count: results.length })}
              className={RESULT_ROW}
            >
              <ResultName name={String(result.name ?? '')} address={String(result.address ?? '')} />
              <SourceMark label={sourceLabel(result, searchSource)} />
            </button>
          ))}
        </div>
      )}
      {/* The same quiet line the desktop form has: the index answers first and
          Google only when it finds nothing, so this is how a list with the wrong
          place on it reaches Google, where Google holds the key slot. */}
      {results.length > 0 && offersGoogleRetry(searchSource, googleAnswers) && (
        <button
          type="button"
          onClick={() => handleSearch('google')}
          disabled={searching}
          className="mt-2 inline-flex items-center gap-1 font-geist text-[0.6875rem] text-m-muted disabled:opacity-60"
        >
          <RotateCcw size={11} strokeWidth={2} aria-hidden="true" />
          {t('places.searchGoogleInstead')}
        </button>
      )}
    </div>
  )
}

function ResultName({ name, address }: { name: string; address?: string | null }) {
  return (
    <span className="min-w-0 flex-1">
      <span dir="auto" className="line-clamp-2 block text-control font-semibold leading-tight text-m-ink">{name}</span>
      {address && <span dir="auto" className="mt-px block truncate text-caption text-m-muted">{address}</span>}
    </span>
  )
}
