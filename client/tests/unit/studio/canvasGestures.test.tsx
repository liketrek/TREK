import { bookDocumentSchema } from '@trek/shared';
import { describe, expect, it } from 'vitest';

import { StudioCanvas } from '../../../src/components/Studio/StudioCanvas';
import { HANDLES, type HandleId, marqueeHits } from '../../../src/components/Studio/studioGestures';
import { snapTargets } from '../../../src/components/Studio/useSpreadInteraction';
import { useStudioStore } from '../../../src/store/studioStore';
import { fireEvent, render } from '../../helpers/render';

const frame = { x: 30, y: 50, w: 60, h: 20 };
const pointerId = 7;

function find(root: Element, selector: string) {
  const found = root.querySelector(selector);
  if (!found) throw new Error(`Missing canvas element: ${selector}`);
  return found;
}

function draw(rotation = 90, pair?: 'group' | 'selection') {
  const photoElement = { id: 'p', kind: 'photo', frame, rotation, group: pair === 'group' ? 'g' : undefined };
  const elements = pair ? [photoElement, { ...photoElement, id: 'q', frame: { ...frame, x: 110 } }] : [photoElement];
  const doc = bookDocumentSchema.parse({
    page: { pageWidth: 200, pageHeight: 200 },
    spreads: [{ id: 's', elements }],
  });
  const spread = doc.spreads[0];
  const store = useStudioStore.getState();
  store.load(doc);
  if (pair === 'group') store.selectGroup(0, 'g', false);
  else store.select(elements.map((el) => el.id));
  const { container } = render(
    <StudioCanvas spread={spread} spreadIndex={0} page={doc.page} zoom={1} pxPerMm={4} bookView={false} dropLabel="" />
  );
  const stage = find(container, '.st-stage');
  const handle = (side: HandleId) => container.querySelectorAll('.st-handle')[HANDLES.indexOf(side)];
  const drag = (target: Element) => fireEvent.pointerDown(target, { pointerId, clientX: 240, clientY: 360 });
  const move = (x: number, y: number, shiftKey = false) =>
    fireEvent.pointerMove(stage, { pointerId, clientX: 240 + x * 4, clientY: 360 + y * 4, shiftKey });
  const photo = (index = 0) => {
    const result = useStudioStore.getState().doc?.spreads[0].elements[index];
    if (!result) throw new Error('Missing photo');
    return result;
  };
  return { stage, handle, drag, move, photo, spread, page: doc.page };
}

describe('Studio canvas gestures (#3568)', () => {
  it.each(['resize', 'rotate'])(
    'keeps %s captured after the handle disappears until release outside the sheet',
    (kind) => {
      const { stage, handle, drag, move, photo } = draw();
      drag(kind === 'resize' ? handle('e') : find(stage, '.st-rotate svg'));
      expect(stage.hasPointerCapture(pointerId)).toBe(true);
      move(30, 200);
      expect(useStudioStore.getState().gestureBase).not.toBeNull();
      fireEvent.pointerUp(stage, { pointerId });
      const released = photo();
      if (kind === 'resize') expect(released.frame.w).toBe(260);
      else expect(released.rotation).not.toBe(90);
      expect(stage.hasPointerCapture(pointerId)).toBe(false);
      expect(useStudioStore.getState().past).toHaveLength(1);
      move(0, 0);
      expect(photo()).toBe(released);
    }
  );

  it('ends a drag when capture is lost and ignores other pointers', () => {
    const { drag, handle, move, photo, stage } = draw();
    drag(handle('e'));
    fireEvent.pointerUp(stage, { pointerId: 2 });
    move(0, 20);
    expect(photo().frame.w).toBe(80);
    fireEvent(stage, new PointerEvent('lostpointercapture', { pointerId, bubbles: true }));
    move(0, 40);
    expect(photo().frame.w).toBe(80);
    expect(useStudioStore.getState().gestureBase).toBeNull();
  });

  it('shows the cursor for the visible direction and keeps the toolbar above the rotated selection', () => {
    const { handle, stage } = draw();
    expect(handle('e')).toHaveStyle({ cursor: 'ns-resize' });
    expect(find(stage, '.st-quickbar')).toHaveStyle({ top: '108px' });
  });

  it('resizes along the turned side, snapping its visible bottom to the middle of the page', () => {
    const { drag, handle, move, photo } = draw();
    drag(handle('e'));
    move(0, 11);
    expect(photo().frame).toEqual({ x: 25, y: 55, w: 70, h: 20 });
  });

  it('keeps the opposite corner fixed when the visible bottom left corner moves', () => {
    const { drag, handle, move, photo } = draw();
    drag(handle('se'));
    move(-8, 16);
    expect(photo().frame).toEqual({ x: 18, y: 54, w: 76, h: 28 });
  });

  it('holds the aspect and the opposite side when dragging a tilted frame with Shift', () => {
    const { drag, handle, move, photo } = draw(45);
    drag(handle('e'));
    move(10, 10, true);
    const f = photo().frame;
    expect(f.w).toBeCloseTo(60 + Math.sqrt(200));
    expect(f.h).toBeCloseTo(f.w / 3);
    expect(f.x + f.w / 2).toBeCloseTo(65);
    expect(f.y + f.h / 2).toBeCloseTo(65);
  });

  it('aligns both visible edges of a tilted photo without moving its opposite corner', () => {
    const { drag, handle, move, photo } = draw(-45);
    drag(handle('se'));
    move(12, 12);
    const { x, y, w, h } = photo().frame;
    const halfSpan = (w + h) / (2 * Math.SQRT2);
    expect(x + w / 2 + halfSpan).toBeCloseTo(100);
    expect(y + h / 2 + halfSpan).toBeCloseTo(100);
    expect(x + w / 2 - halfSpan).toBeCloseTo(60 - 40 / Math.SQRT2);
    expect(y + h / 2 + (w - h) / (2 * Math.SQRT2)).toBeCloseTo(60 + 20 / Math.SQRT2);
  });

  it('uses the visible edges for both stationary targets and moving frames', () => {
    const { stage, drag, move, photo, spread, page } = draw(-90);
    const { xs, ys } = snapTargets(spread, page, new Set());
    expect(xs).toContain(70);
    expect(ys).toContain(90);
    drag(find(stage, '.st-sheet > :last-child'));
    move(29, 11);
    expect(photo().frame).toEqual({ ...frame, x: 60, y: 60 });
  });

  it('leaves an upright frame aligned to its original axes', () => {
    const { drag, handle, move, photo } = draw(0);
    drag(handle('e'));
    move(11, 12);
    expect(photo().frame).toEqual({ ...frame, w: 70 });
  });

  it('clamps a turned frame against its fixed side without flipping', () => {
    const { drag, handle, move, photo } = draw(180);
    drag(handle('w'));
    move(-80, 0);
    expect(photo().frame).toEqual({ ...frame, w: 4 });
  });

  it.each(['group', 'selection'] as const)('scales the visible width of a %s of turned photos', (pair) => {
    const { drag, handle, move, photo, stage } = draw(90, pair);
    const box = find(stage, '.st-select-box');
    expect(box).toHaveStyle({ left: '200px', top: '120px', width: '400px', height: '240px' });
    drag(handle('e'));
    move(20, 0);
    expect(photo().frame).toEqual({ x: 32, y: 48, w: 60, h: 24 });
    expect(photo(1).frame).toEqual({ x: 128, y: 48, w: 60, h: 24 });
    fireEvent.pointerUp(stage, { pointerId });
    expect(useStudioStore.getState().past).toHaveLength(1);
  });

  it('scales a turned group proportionally about the fixed visible corner with Shift', () => {
    const { drag, handle, move, photo } = draw(-90, 'group');
    drag(handle('se'));
    move(50, 0, true);
    expect(photo().frame).toEqual({ x: 20, y: 60, w: 90, h: 30 });
    expect(photo(1).frame).toEqual({ x: 140, y: 60, w: 90, h: 30 });
  });

  it('only replaces a photo if the drop hits the turned frame', () => {
    const { stage, photo } = draw();
    const dragPhoto = (type: string, x: number, y: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x * 4, clientY: y * 4 });
      Object.defineProperty(event, 'dataTransfer', {
        value: {
          types: ['application/x-trek-photo'],
          getData: (key: string) => (key === 'application/x-trek-photo' ? '42' : ''),
        },
      });
      fireEvent(stage, event);
    };
    dragPhoto('dragover', 35, 60);
    expect(stage.querySelector('.st-drop')).toBeNull();
    dragPhoto('dragover', 60, 35);
    expect(find(stage, '.st-drop')).toHaveStyle({ transform: 'rotate(90deg)' });
    dragPhoto('drop', 60, 35);
    expect(photo()).toMatchObject({ photoId: 42 });
  });

  it('selects a rotated photo by its visible edge, excluding empty corners of its bounding box', () => {
    const { spread } = draw(45);
    expect(marqueeHits(spread, { x: 32, y: 32, w: 12, h: 12 })).toEqual(['p']);
    expect(marqueeHits(spread, { x: 32, y: 78, w: 8, h: 8 })).toEqual([]);
    expect(marqueeHits(spread, { x: 32, y: 53, w: 5, h: 8 })).toEqual([]);
    expect(marqueeHits(spread, { x: 58, y: 58, w: 4, h: 4 })).toEqual([]);
  });
});
