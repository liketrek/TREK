import { MAX_TRIP_TAGS, uniqueTripTags } from '@trek/shared'

export function tripTagOptions(trips: readonly { tags?: string[] }[], locale: string): string[] {
  return uniqueTripTags(trips.flatMap(trip => trip.tags ?? []))
    .sort((a, b) => a.localeCompare(b, locale))
}

export function tripTagsToSave(tags: string[], draft: string, previous: string[] = []): { tags?: string[] } {
  const next = uniqueTripTags([...tags, draft]).slice(0, MAX_TRIP_TAGS)
  return next.length === previous.length && next.every((tag, index) => tag === previous[index])
    ? {} : { tags: next }
}
