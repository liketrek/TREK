import { DEFAULT_ALLOWED_FILE_TYPES, isUploadTypeAllowed } from './file-types';

import { describe, expect, it } from 'vitest';

describe('DEFAULT_ALLOWED_FILE_TYPES', () => {
  it('takes the .eml mail a booking import attaches to the booking (#3349)', () => {
    expect(DEFAULT_ALLOWED_FILE_TYPES.split(',')).toContain('eml');
  });

  it('is a plain comma list of lower case extensions without dots or blanks', () => {
    for (const ext of DEFAULT_ALLOWED_FILE_TYPES.split(',')) expect(ext).toMatch(/^[a-z0-9]+$/);
  });
});

describe('isUploadTypeAllowed', () => {
  it('refuses a blocked extension or an SVG even under the wildcard', () => {
    expect(isUploadTypeAllowed('confirmation.html', 'text/html', '*')).toBe(false);
    expect(isUploadTypeAllowed('Page.HTM', '', '*')).toBe(false);
    expect(isUploadTypeAllowed('logo.png', 'image/svg+xml', '*')).toBe(false);
  });

  it('takes what the list names, video always, and nothing else', () => {
    expect(isUploadTypeAllowed('mail.EML', 'message/rfc822', 'pdf, eml')).toBe(true);
    expect(isUploadTypeAllowed('mail.eml', 'message/rfc822', 'pdf,jpg')).toBe(false);
    expect(isUploadTypeAllowed('clip.mov', 'video/quicktime', 'pdf')).toBe(true);
    expect(isUploadTypeAllowed('notes.txt', 'text/plain', '*')).toBe(true);
  });

  it('reads the extension as the server path module does', () => {
    expect(isUploadTypeAllowed('.eml', '', 'eml')).toBe(false);
    expect(isUploadTypeAllowed('dir.pdf/mail', '', 'pdf')).toBe(false);
    expect(isUploadTypeAllowed('a/b/booking.pdf', '', 'pdf')).toBe(true);
  });
});
