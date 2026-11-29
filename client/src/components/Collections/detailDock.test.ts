// FE-COMP-DETAILDOCK-001 to FE-COMP-DETAILDOCK-009
import { detailDock, dockStyle } from './detailDock';

const MAP = { left: 300, width: 900 };
const LIST = { left: 0, width: 360 };

describe('detailDock', () => {
  it('FE-COMP-DETAILDOCK-001: without a split the sheet is centred', () => {
    expect(detailDock(false, 'map', MAP, LIST)).toBeNull();
    expect(detailDock(false, 'list', MAP, LIST)).toBeNull();
  });

  it('FE-COMP-DETAILDOCK-002: in the list view it docks over the list column', () => {
    expect(detailDock(true, 'list', MAP, LIST)).toBe(LIST);
  });

  it('FE-COMP-DETAILDOCK-003: the list view with no measured column has no dock', () => {
    expect(detailDock(true, 'list', MAP, null)).toBeNull();
    expect(detailDock(true, 'list', MAP, undefined)).toBeNull();
  });

  it('FE-COMP-DETAILDOCK-004: any view other than the map counts as the list view', () => {
    expect(detailDock(true, 'grid', MAP, LIST)).toBe(LIST);
  });

  it('FE-COMP-DETAILDOCK-005: on the map it docks on the map start edge, inset by 12 and capped at 420 wide', () => {
    expect(detailDock(true, 'map', MAP, LIST)).toEqual({ left: 312, width: 420 });
  });

  it('FE-COMP-DETAILDOCK-006: a map narrower than the cap leaves 12 on each side', () => {
    expect(detailDock(true, 'map', { left: 10, width: 300 }, LIST)).toEqual({ left: 22, width: 276 });
  });

  it('FE-COMP-DETAILDOCK-007: a map exactly at the cap plus margins keeps 420', () => {
    expect(detailDock(true, 'map', { left: 0, width: 444 }, LIST)).toEqual({ left: 12, width: 420 });
  });

  it('FE-COMP-DETAILDOCK-008: the map view with no measured map has no dock', () => {
    expect(detailDock(true, 'map', null, LIST)).toBeNull();
    expect(detailDock(true, 'map', undefined, LIST)).toBeNull();
  });
});

describe('dockStyle', () => {
  it('FE-COMP-DETAILDOCK-009: turns a column into a style without the centring transform, nothing when centred', () => {
    expect(dockStyle({ left: 12, width: 420 })).toEqual({ left: 12, width: 420, transform: 'none' });
    expect(dockStyle(null)).toBeUndefined();
    expect(dockStyle(undefined)).toBeUndefined();
  });
});
