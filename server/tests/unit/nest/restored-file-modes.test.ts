import { giveRestoredModes } from '../../../src/nest/common/restored-file-modes';

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const modeOf = (p: string): number => fs.statSync(p).mode & 0o777;

describe('giveRestoredModes', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'trek-restored-modes-'));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it.skipIf(process.platform === 'win32')('gives staged folders and files their usual modes', () => {
    const nested = path.join(root, 'files', 'deep');
    fs.mkdirSync(nested, { recursive: true, mode: 0o700 });
    const file = path.join(nested, 'a.pdf');
    fs.writeFileSync(file, 'upload', { mode: 0o600 });
    const outside = path.join(os.tmpdir(), `trek-restored-outside-${process.pid}`);
    fs.writeFileSync(outside, 'not ours', { mode: 0o600 });
    fs.symlinkSync(outside, path.join(root, 'link'));

    try {
      giveRestoredModes(root);

      expect(modeOf(root)).toBe(0o755);
      expect(modeOf(path.join(root, 'files'))).toBe(0o755);
      expect(modeOf(nested)).toBe(0o755);
      expect(modeOf(file)).toBe(0o644);
      expect(modeOf(outside)).toBe(0o600);
    } finally {
      fs.rmSync(outside, { force: true });
    }
  });

  it('warns once, with a count, when a filesystem without modes refuses', () => {
    fs.mkdirSync(path.join(root, 'files'));
    fs.writeFileSync(path.join(root, 'files', 'a.pdf'), 'upload');
    vi.spyOn(fs, 'chmodSync').mockImplementation(() => {
      throw Object.assign(new Error('not permitted'), { code: 'EPERM' });
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    giveRestoredModes(root);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('3 of the restored entries'));
  });

  it('counts a folder it cannot list instead of throwing', () => {
    vi.spyOn(fs, 'readdirSync').mockImplementation(() => {
      throw Object.assign(new Error('denied'), { code: 'EACCES' });
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(() => giveRestoredModes(root)).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('1 of the restored entries'));
  });
});
