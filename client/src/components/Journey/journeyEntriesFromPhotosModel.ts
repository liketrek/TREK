import type { JourneyEntriesFromPhotosCluster, JourneyEntriesFromPhotosCreateRequest } from '@trek/shared';

/**
 * What the traveller chose of a preview (#1920): which groups become drafts
 * and the titles they edited. A group is known by its first photo, so a
 * fresh preview keeps the choice for the groups that are still there.
 */
export interface FromPhotosChoice {
  selected: ReadonlySet<number>;
  /** Edited titles by group key; a group not listed keeps its suggestion. */
  titles: Readonly<Record<number, string>>;
}

/** The key of a group: its first photo, which belongs to no other group. */
export function clusterKey(cluster: JourneyEntriesFromPhotosCluster): number {
  return cluster.photoIds[0] ?? cluster.coverPhotoId;
}

/** Every group chosen, no title edited: what a fresh preview starts with. */
export function initialChoice(clusters: readonly JourneyEntriesFromPhotosCluster[]): FromPhotosChoice {
  return { selected: new Set(clusters.map(clusterKey)), titles: {} };
}

/** A choice carried over to a new preview: groups still there keep their state, new ones are chosen. */
export function carryChoice(
  previous: FromPhotosChoice | null,
  previousKeys: readonly number[],
  clusters: readonly JourneyEntriesFromPhotosCluster[]
): FromPhotosChoice {
  if (!previous) return initialChoice(clusters);
  const known = new Set(previousKeys);
  const selected = new Set<number>();
  const titles: Record<number, string> = {};
  for (const cluster of clusters) {
    const key = clusterKey(cluster);
    if (!known.has(key) || previous.selected.has(key)) selected.add(key);
    const title = previous.titles[key];
    if (title !== undefined) titles[key] = title;
  }
  return { selected, titles };
}

export function toggleCluster(choice: FromPhotosChoice, key: number): FromPhotosChoice {
  const selected = new Set(choice.selected);
  if (selected.has(key)) selected.delete(key);
  else selected.add(key);
  return { ...choice, selected };
}

export function chooseAll(
  choice: FromPhotosChoice,
  clusters: readonly JourneyEntriesFromPhotosCluster[],
  on: boolean
): FromPhotosChoice {
  return { ...choice, selected: new Set(on ? clusters.map(clusterKey) : []) };
}

export function renameCluster(choice: FromPhotosChoice, key: number, title: string): FromPhotosChoice {
  return { ...choice, titles: { ...choice.titles, [key]: title } };
}

/** The title a group goes in under: the edited one when it holds more than blanks, else the suggestion. */
export function titleOf(choice: FromPhotosChoice, cluster: JourneyEntriesFromPhotosCluster): string {
  const edited = choice.titles[clusterKey(cluster)]?.trim();
  return edited ? edited.slice(0, 255) : cluster.suggestedTitle;
}

/**
 * The create request for the chosen groups, in the order they were lived:
 * each with its photos, its title and the place name the preview found.
 * Null while nothing is chosen.
 */
export function requestOf(
  clusters: readonly JourneyEntriesFromPhotosCluster[],
  choice: FromPhotosChoice,
  options: { timezone?: string; lang?: string }
): JourneyEntriesFromPhotosCreateRequest | null {
  const groups = clusters
    .filter((cluster) => choice.selected.has(clusterKey(cluster)))
    .map((cluster) => ({
      photoIds: cluster.photoIds,
      title: titleOf(choice, cluster),
      ...(cluster.locationName ? { locationName: cluster.locationName } : {}),
    }));
  if (!groups.length) return null;
  return {
    groups,
    ...(options.timezone ? { timezone: options.timezone } : {}),
    ...(options.lang ? { lang: options.lang } : {}),
  };
}
