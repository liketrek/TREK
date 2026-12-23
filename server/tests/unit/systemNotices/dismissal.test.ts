import { isDismissalCurrent } from '../../../src/systemNotices/service.js';

import { describe, it, expect } from 'vitest';

describe('isDismissalCurrent', () => {
  it('keeps a one-time notice dismissed on every later version', () => {
    expect(isDismissalCurrent(undefined, '3.0.0', '6.1.2')).toBe(true);
  });

  it('brings a per-version notice back on any upgrade, a patch release included', () => {
    expect(isDismissalCurrent('per-version', '5.3.1', '5.3.1')).toBe(true);
    expect(isDismissalCurrent('per-version', '5.3.1', '5.3.2')).toBe(false);
  });

  it('keeps a per-minor notice dismissed across patch releases of the same line', () => {
    expect(isDismissalCurrent('per-minor', '5.3.1', '5.3.2')).toBe(true);
    expect(isDismissalCurrent('per-minor', '5.3.0', '5.3.9')).toBe(true);
  });

  it('brings a per-minor notice back on a minor or major upgrade', () => {
    expect(isDismissalCurrent('per-minor', '5.3.2', '5.4.0')).toBe(false);
    expect(isDismissalCurrent('per-minor', '5.3.0', '6.0.0')).toBe(false);
    expect(isDismissalCurrent('per-minor', '5.3.9', '5.4.1')).toBe(false);
  });

  it('counts a prerelease dismissal as older than its release', () => {
    expect(isDismissalCurrent('per-minor', '5.4.0-pre.2', '5.4.0')).toBe(false);
    expect(isDismissalCurrent('per-minor', '5.4.0', '5.4.1')).toBe(true);
  });

  it('keeps a per-minor notice dismissed on the prerelease it was closed on', () => {
    expect(isDismissalCurrent('per-minor', '5.4.0-pre.2', '5.4.0-pre.2')).toBe(true);
    expect(isDismissalCurrent('per-minor', '6.0.0-pre.1', '6.0.0-pre.1')).toBe(true);
    expect(isDismissalCurrent('per-minor', '5.4.0-pre.2', '5.4.0-pre.3')).toBe(false);
    expect(isDismissalCurrent('per-minor', '5.3.2', '5.4.0-pre.2')).toBe(false);
    expect(isDismissalCurrent('per-minor', '5.4.0', '5.4.1-pre.1')).toBe(true);
  });

  it('treats a missing or unreadable dismissal version as 0.0.0', () => {
    expect(isDismissalCurrent('per-minor', null, '5.3.2')).toBe(false);
    expect(isDismissalCurrent('per-minor', 'garbage', '5.3.2')).toBe(false);
  });
});
