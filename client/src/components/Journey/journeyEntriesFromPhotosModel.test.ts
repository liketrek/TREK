// FE-JRN-FROMPHOTOS-MODEL-001 to FE-JRN-FROMPHOTOS-MODEL-004
//
// #1920: what the traveller chose of a preview, and the create request it becomes.
import type { JourneyEntriesFromPhotosCluster } from '@trek/shared';
import { describe, expect, it } from 'vitest';
import {
  carryChoice,
  chooseAll,
  clusterKey,
  initialChoice,
  renameCluster,
  requestOf,
  titleOf,
  toggleCluster,
} from './journeyEntriesFromPhotosModel';

function cluster(
  photoIds: number[],
  over: Partial<JourneyEntriesFromPhotosCluster> = {}
): JourneyEntriesFromPhotosCluster {
  return {
    date: '2026-05-14',
    startTime: '09:00',
    endTime: '10:00',
    timezone: 'Europe/Rome',
    lat: null,
    lng: null,
    countryCode: null,
    locationName: null,
    suggestedTitle: '14 May 2026',
    titleSource: 'date',
    photoIds,
    photoCount: photoIds.length,
    coverPhotoId: photoIds[0] ?? 1,
    ...over,
  };
}

const VENICE = cluster([4, 5], { locationName: 'Venezia', suggestedTitle: 'Venezia', titleSource: 'place' });
const DAY = cluster([6]);

describe('journeyEntriesFromPhotosModel', () => {
  it('FE-JRN-FROMPHOTOS-MODEL-001: a fresh preview chooses every group, and a group is known by its first photo', () => {
    expect(clusterKey(VENICE)).toBe(4);
    const choice = initialChoice([VENICE, DAY]);
    expect([...choice.selected]).toEqual([4, 6]);
    expect(choice.titles).toEqual({});
  });

  it('FE-JRN-FROMPHOTOS-MODEL-002: toggling, choosing all or none and renaming change only what they name', () => {
    let choice = initialChoice([VENICE, DAY]);
    choice = toggleCluster(choice, 6);
    expect([...choice.selected]).toEqual([4]);
    choice = toggleCluster(choice, 6);
    expect(choice.selected.has(6)).toBe(true);
    expect(chooseAll(choice, [VENICE, DAY], false).selected.size).toBe(0);
    expect(chooseAll(chooseAll(choice, [VENICE, DAY], false), [VENICE, DAY], true).selected.size).toBe(2);
    choice = renameCluster(choice, 4, '  San Marco ');
    expect(titleOf(choice, VENICE)).toBe('San Marco');
    expect(titleOf(renameCluster(choice, 4, '   '), VENICE)).toBe('Venezia');
    expect(titleOf(choice, DAY)).toBe('14 May 2026');
  });

  it('FE-JRN-FROMPHOTOS-MODEL-003: a new preview keeps the choice of the groups still there and chooses new ones', () => {
    let choice = toggleCluster(initialChoice([VENICE, DAY]), 6);
    choice = renameCluster(choice, 4, 'San Marco');
    const later = cluster([7]);
    const carried = carryChoice(choice, [4, 6], [VENICE, DAY, later]);
    expect([...carried.selected].sort()).toEqual([4, 7]);
    expect(carried.titles).toEqual({ 4: 'San Marco' });
    expect(carryChoice(null, [], [DAY]).selected.has(6)).toBe(true);
  });

  it('FE-JRN-FROMPHOTOS-MODEL-004: the request holds the chosen groups with their titles and place names, or nothing', () => {
    const choice = renameCluster(initialChoice([VENICE, DAY]), 6, 'Rainy day');
    expect(requestOf([VENICE, DAY], choice, { timezone: 'Europe/Rome', lang: 'de-DE' })).toEqual({
      groups: [
        { photoIds: [4, 5], title: 'Venezia', locationName: 'Venezia' },
        { photoIds: [6], title: 'Rainy day' },
      ],
      timezone: 'Europe/Rome',
      lang: 'de-DE',
    });
    expect(requestOf([VENICE], toggleCluster(choice, 4), {})).toBeNull();
    expect(requestOf([DAY], choice, {})).toEqual({ groups: [{ photoIds: [6], title: 'Rainy day' }] });
  });
});
