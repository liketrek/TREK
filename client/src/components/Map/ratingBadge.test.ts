import { describe, it, expect } from 'vitest'
import { cornerBadgeHtml, ratingBadgeHtml } from './ratingBadge'

describe('ratingBadgeHtml', () => {
  it('FE-MAP-RATINGBADGE-001: shows a whole rating without a decimal', () => {
    // "4" reads faster than "4.0", and at this size every character costs.
    expect(ratingBadgeHtml(4)).toContain('>4<')
    expect(ratingBadgeHtml(4)).not.toContain('4.0')
  })

  it('FE-MAP-RATINGBADGE-002: keeps one decimal where an average has one', () => {
    expect(ratingBadgeHtml(4.5)).toContain('>4.5<')
    expect(ratingBadgeHtml(4.25)).toContain('>4.3<')
  })

  it('FE-MAP-RATINGBADGE-003: draws nothing without a rating', () => {
    // An unrated place is most of them. A badge on every marker would say nothing and
    // cover the photo it sits on.
    expect(ratingBadgeHtml(null)).toBe('')
    expect(ratingBadgeHtml(undefined)).toBe('')
    expect(ratingBadgeHtml(0)).toBe('')
  })
})

describe('cornerBadgeHtml', () => {
  it('FE-MAP-RATINGBADGE-101: day numbers win the corner over the rating', () => {
    const html = cornerBadgeHtml([2, 5], 4.5, true, -4);
    expect(html).toContain('2 · 5');
    expect(html).toContain('bottom:-4px;inset-inline-end:-4px');
    expect(html).not.toContain('trek-rating-badge');
  });

  it('FE-MAP-RATINGBADGE-102: without numbers the rating shows when asked for, else nothing', () => {
    expect(cornerBadgeHtml(null, 4, true, -2)).toContain('trek-rating-badge');
    expect(cornerBadgeHtml([], 4, false, -2)).toBe('');
    expect(cornerBadgeHtml([3], null, true, -2)).toContain('height:18px');
  });
});
