// FE-JRN-GPX-IMPORT-HOOK-001 to FE-JRN-GPX-IMPORT-HOOK-003
//
// #3085: a GPX file read into a journey as recorded days, the days handed on at
// once and a refusal said in the reader's language.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildRecordedDay } from '../../../tests/helpers/journeyRecording';
import { act, renderHook } from '../../../tests/helpers/render';
import { useJourneyGpxImport } from './useJourneyGpxImport';

const repo = vi.hoisted(() => ({ importGpx: vi.fn() }));
vi.mock('../../repo/journeyRecordingsRepo', () => ({ journeyRecordingsRepo: repo }));

const FILE = new Blob(['<gpx/>'], { type: 'application/gpx+xml' });

beforeEach(() => {
  repo.importGpx.mockReset();
});

describe('useJourneyGpxImport', () => {
  it('FE-JRN-GPX-IMPORT-HOOK-001: reads the file and hands the kept days on at once', async () => {
    const day = buildRecordedDay({ source: 'gpx' });
    const result = { days: [{ day, outcome: 'created' as const }], untimedPoints: 3 };
    repo.importGpx.mockResolvedValue(result);
    const onKept = vi.fn();
    const { result: hook } = renderHook(() => useJourneyGpxImport(7, onKept));

    let answer: unknown;
    await act(async () => {
      answer = await hook.current.importGpx(FILE, { date: '2026-05-14' });
    });

    expect(answer).toEqual(result);
    expect(repo.importGpx).toHaveBeenCalledWith(7, FILE, { date: '2026-05-14' });
    expect(onKept).toHaveBeenCalledWith([day]);
    expect(hook.current).toMatchObject({ busy: false, error: null, result });

    act(() => hook.current.reset());
    expect(hook.current.result).toBeNull();
  });

  it('FE-JRN-GPX-IMPORT-HOOK-002: a refused file keeps nothing and says why', async () => {
    repo.importGpx.mockRejectedValue({ response: { status: 422, data: { code: 'gpx_no_times' } } });
    const onKept = vi.fn();
    const { result: hook } = renderHook(() => useJourneyGpxImport(7, onKept));

    let answer: unknown;
    await act(async () => {
      answer = await hook.current.importGpx(FILE);
    });

    expect(answer).toBeNull();
    expect(onKept).not.toHaveBeenCalled();
    expect(hook.current.busy).toBe(false);
    expect(hook.current.error).toBeTruthy();
    expect(hook.current.result).toBeNull();
  });

  it('FE-JRN-GPX-IMPORT-HOOK-003: no journey yet, nothing sent', async () => {
    const { result: hook } = renderHook(() => useJourneyGpxImport(null, vi.fn()));
    let answer: unknown = 'unset';
    await act(async () => {
      answer = await hook.current.importGpx(FILE);
    });
    expect(answer).toBeNull();
    expect(repo.importGpx).not.toHaveBeenCalled();
  });
});
