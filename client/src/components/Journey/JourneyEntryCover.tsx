import { MapPin, Play, Plus } from 'lucide-react'
import { useTranslation } from '../../i18n'
import { moodMeta, weatherMeta } from '../../mobile/screens/journey/mobileJourneyMeta'
import { posterlessVideo } from '../../pages/journeyDetail/JourneyDetailPage.helpers'
import CountryFlag from '../shared/CountryFlag'
import { cardDateLabel, cardPhotoId, cardPlace, cardTitle, type CardPhoto } from './journeyCard'
import type { JourneyEntry } from '../../store/journeyStore'

/**
 * One entry of the phone timeline: the photo IS the card.
 *
 * It used to be a 64px thumbnail beside three lines of text, which spent the
 * card's width on a story nobody reads at that size and left the title truncated
 * after a handful of characters (discussion #2299). Now the picture fills the
 * card and the words sit on it: title and place bottom-left, where the eye lands,
 * and the two facts that place the moment — which country, which day — in the
 * corners above.
 *
 * The day is carried by the colour rather than by a number. A numbered card only
 * answers "how many stops into this day am I", which is not a question anyone
 * asks; the day scrubber above the carousel answers the one they do.
 *
 * Photos fill the cover. The mobile shell uses a neutral card for entries
 * without a photo and a lighter active treatment over the map.
 */

/** A card's photo, plus what says whether a clip has a poster to draw (#2341). */
export interface CoverPhoto extends CardPhoto {
  media_type?: string | null
  provider?: string | null
  thumbnail_path?: string | null
}

/** The subset of an entry a card reads. Shared journeys hand over less than the journey's own. */
export interface CoverEntry {
  id: number
  type: JourneyEntry['type']
  title?: string | null
  story?: string | null
  location_name?: string | null
  location_lat?: number | null
  location_lng?: number | null
  country_code?: string | null
  entry_date: string
  entry_time?: string | null
  mood?: string | null
  weather?: string | null
  photos?: CoverPhoto[]
}

interface Props {
  entry: CoverEntry | JourneyEntry
  /** The colour of the day this entry belongs to, from `DAY_COLORS`. */
  dayColor: string
  isActive: boolean
  onClick: () => void
  /** Off when the journey has put that field away (journey settings). */
  showMood?: boolean
  showWeather?: boolean
  /** The public journey page serves photos through a share token. */
  photoUrlFor?: (photoId: number) => string
  tone?: 'app' | 'mobile'
  /**
   * large: the card a wide window shows (an iPad, a foldable unfolded), with
   * the room for a two-line name and the whole place under it. compact: a phone
   * on its side, where a regular card left the map a strip 30px tall.
   */
  size?: 'compact' | 'regular' | 'large'
}

export default function JourneyEntryCover({
  entry,
  dayColor,
  isActive,
  onClick,
  showMood = true,
  showWeather = true,
  photoUrlFor,
  tone = 'app',
  size = 'regular',
}: Props) {
  const large = size === 'large'
  const mobile = tone === 'mobile'
  const box = size === 'compact' ? 'h-[112px] w-[124px]'
    : large ? (mobile ? 'h-[144px] w-[176px]' : 'h-[196px] w-[176px]')
    : mobile ? 'h-[116px] w-[144px]' : 'h-[152px] w-[136px]'
  const { t, locale } = useTranslation()
  const isSuggestion = entry.type === 'skeleton'

  const first = entry.photos?.[0]
  const photoId = cardPhotoId(first)
  // A clip without a poster has no picture to fill the card with; its thumbnail
  // route 404s and an <img> pointed at it would draw the broken glyph (#2341).
  const posterless = first != null && posterlessVideo(first)
  // The card fills its tile with the photo, too large for the thumbnail (#2874).
  const src = photoId == null || posterless ? null : photoUrlFor ? photoUrlFor(photoId) : `/api/photos/${photoId}/preview`

  const title = cardTitle(entry, t)
  const place = cardPlace(entry)
  const date = cardDateLabel(entry.entry_date, locale)
  const mood = showMood ? moodMeta(entry.mood) : undefined
  const weather = showWeather ? weatherMeta(entry.weather) : undefined

  if (mobile) {
    return (
      <button type="button" onClick={onClick} aria-current={isActive ? 'true' : undefined}
        className={`relative isolate flex ${box} flex-none origin-bottom flex-col justify-between overflow-hidden rounded-[18px] border bg-m-sheetop p-2.5 text-start shadow-sm transition-transform motion-reduce:transition-none ${src ? 'text-[color:var(--m-viewer-ink)]' : 'text-m-ink'} ${isActive ? 'z-[1] scale-[1.035]' : 'border-m-rowbr'}`}
        style={isActive ? { borderColor: dayColor } : undefined}
      >
        {src && (
          <>
            <img src={src} alt="" loading="lazy" className="absolute inset-0 -z-10 size-full rounded-[inherit] object-cover" />
            <span className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-24 bg-gradient-to-t from-[color:var(--m-viewer-bg)] via-[color:var(--overlay)] to-transparent" />
          </>
        )}
        {isSuggestion && <span className="sr-only">{t('journey.entry.suggestion')}</span>}
        <span className="flex w-full min-w-0 items-start justify-between gap-1.5">
          <span className="flex min-w-0 flex-wrap items-center gap-1">
            <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-caption font-medium ${src ? 'bg-[color:var(--overlay)]' : 'bg-m-ic text-m-muted'}`}>{date}</span>
            {mood && <mood.icon size={12} style={{ color: mood.color }} />}
            {weather && <weather.icon size={12} className={src ? undefined : 'text-m-muted'} />}
          </span>
          {posterless && (
            <span className="grid h-9 w-12 flex-none place-items-center rounded-lg bg-m-ic text-m-muted">
              <Play size={14} fill="currentColor" />
            </span>
          )}
        </span>
        <span className="flex w-full min-w-0 flex-col gap-0.5">
          <bdi className="line-clamp-2 text-control font-semibold leading-tight">{title}</bdi>
          {place && (
            <span className={`flex min-w-0 items-center gap-1 text-caption leading-snug ${src ? '' : 'text-m-muted'}`}>
              {entry.country_code && <span className="flex-none"><CountryFlag code={entry.country_code} size={12} /></span>}
              <bdi className="truncate">{place}</bdi>
            </span>
          )}
        </span>
      </button>
    )
  }

  // One ground for every corner mark. Dark rather than a white veil: these sit on
  // whatever photograph the traveller took, and a bright sky swallowed the white one.
  const badge = 'rounded-full bg-black/45 px-[7px] py-[2px] text-[10px] font-bold whitespace-nowrap text-white backdrop-blur-[2px]'
  const badgeDot = 'flex h-[18px] w-[18px] items-center justify-center rounded-full bg-black/45 backdrop-blur-[2px]'

  return (
    <button
      type="button"
      onClick={onClick}
      // The whole card is the photo, so its own ring is what separates it from the
      // map behind. A suggestion is drawn as an outline rather than a solid thing:
      // it is somewhere you planned to be, not somewhere you have written about.
      //
      // Every card takes the same room and the active one is only drawn larger:
      // growing its box moved every card after it once a swipe had landed, and the
      // snap then pulled the strip again, which read as a jolt (carousels keep the
      // room for it with their gap and top padding).
      className={`relative text-white ${box} flex-none origin-bottom overflow-hidden rounded-[18px] text-start transition-[transform,box-shadow] duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${
        isActive ? 'z-[1] scale-[1.18] shadow-[0_18px_40px_-16px_rgba(0,0,0,.55)]' : 'scale-100 shadow-[0_10px_24px_-14px_rgba(0,0,0,.5)]'
      } ${src ? '' : 'bg-white dark:bg-zinc-800'} ${isSuggestion ? 'opacity-90' : ''}`}
      // backgroundImage, not background: the shorthand would drop the opaque colour
      // the class supplies and leave the map showing through a card that is only a
      // faint wash of the day's colour.
      // The day is the card's own edge rather than a bar along its foot: a hairline
      // all the way round groups a day at a glance without taking a strip of the
      // photograph. The active card gets a heavier one of the same colour.
      //
      // Inset, not an outer ring: the carousel scrolls, so it clips, and an outer
      // ring lost its top edge to that clip.
      style={{
        boxShadow: `inset 0 0 0 ${isActive ? 2.5 : 1.5}px ${dayColor}${isActive ? '' : 'b3'}`,
        ...(src ? null : { backgroundImage: `linear-gradient(160deg, ${dayColor}2e, ${dayColor}0d)` }),
      }}
    >
      {src ? (
        <img src={src} alt="" loading="lazy" className="absolute inset-0 h-full w-full rounded-[18px] object-cover" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center">
          {posterless
            ? <Play size={24} strokeWidth={1.8} fill="currentColor" className="ms-0.5 opacity-60" style={{ color: dayColor }} />
            : <MapPin size={24} strokeWidth={1.8} className="opacity-60" style={{ color: dayColor }} />}
        </span>
      )}

      {/* Two washes rather than one: the top corners carry small marks that would
          otherwise sit on a bright sky, and the bottom has to hold two lines of text. */}
      <span className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/45 to-transparent" />
      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/45 to-transparent" />

      {/* Just the flag: it is already a coloured mark of its own, and a chip behind
          it only added a second shape to read. A drop shadow does the work the chip
          was doing, against a bright sky. Sized and placed to sit on the same line
          as the date opposite it. */}
      {entry.country_code && (
        <span className="absolute start-2 top-2 flex h-[18px] items-center drop-shadow-[0_1px_3px_rgba(0,0,0,.6)]">
          <CountryFlag code={entry.country_code} size={14} />
        </span>
      )}
      {/* A mark rather than the word: "Suggestion" spelled out took a third of a
          136px card and pushed the date off it. The plus is the same promise the
          desktop suggestion card makes with its Add Entry button, and the card's
          italic, dimmed title carries the rest. */}
      {isSuggestion && (
        <span
          className={`absolute top-2 ${entry.country_code ? 'start-[30px]' : 'start-2'} ${badgeDot}`}
          title={t('journey.entry.suggestion')}
          aria-label={t('journey.entry.suggestion')}
        >
          <Plus size={12} strokeWidth={2.8} />
        </span>
      )}

      {/* Top right: when, and how it was. They fit beside each other now that the
          flag on the left is a bare mark rather than a chip of its own. */}
      <span className="absolute end-2 top-2 flex items-center gap-1">
        {mood && (
          <span className={badgeDot} style={{ color: mood.color }}>
            <mood.icon size={11} strokeWidth={2.4} />
          </span>
        )}
        {weather && (
          <span className={badgeDot}>
            <weather.icon size={11} strokeWidth={2.4} />
          </span>
        )}
        <span className={badge}>{date}</span>
      </span>

      {/* Bottom: the name gets the room the thumbnail layout never had. */}
      <span className="absolute inset-x-0 bottom-0 flex flex-col gap-[1px] px-[10px] pb-[10px]">
        <span className={`line-clamp-2 text-[13px] leading-[1.25] font-bold drop-shadow-[0_1px_3px_rgba(0,0,0,.6)] ${isSuggestion ? 'italic' : ''}`}>
          {title}
        </span>
        {place && (
          <span className={`${large ? 'line-clamp-2' : 'truncate'} text-[10.5px] leading-[1.3] font-medium text-white/80 drop-shadow-[0_1px_3px_rgba(0,0,0,.6)]`}>
            {place}
          </span>
        )}
      </span>

    </button>
  )
}
