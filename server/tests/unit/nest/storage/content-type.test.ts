import { contentTypeFor, journeyInlineType } from '../../../../src/nest/storage/content-type';

import { describe, it, expect } from 'vitest';

describe('contentTypeFor', () => {
  it('CTYPE-001 maps common extensions, case-insensitively, and falls back to octet-stream', () => {
    expect(contentTypeFor('files/a1b2.pdf')).toBe('application/pdf');
    expect(contentTypeFor('covers/x.JPG')).toBe('image/jpeg');
    expect(contentTypeFor('journey/clip.mp4')).toBe('video/mp4');
    expect(contentTypeFor('files/notes.txt')).toBe('text/plain');
    expect(contentTypeFor('files/archive.zip')).toBe('application/zip');
    expect(contentTypeFor('files/no-extension')).toBe('application/octet-stream');
    expect(contentTypeFor('files/weird.xyzzy')).toBe('application/octet-stream');
  });
});

describe('journeyInlineType', () => {
  it.each([
    ['picture.apng', 'image/apng'],
    ['picture.HEIF', 'image/heif'],
    ['clip.M4V', 'video/mp4'],
    ['clip.webm', 'video/webm'],
    ['unknown.svg', undefined],
    ['unknown.txt', undefined],
  ] as const)('uses the inline media type for %s', (name, type) => {
    expect(journeyInlineType(name)).toBe(type);
  });
});
