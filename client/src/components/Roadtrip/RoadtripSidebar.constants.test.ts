import { describe, expect, it } from 'vitest'
import { DAY_BADGE, DISC, RAIL_DASH, RAIL_GRID, STAT_LABEL } from './RoadtripSidebar.constants'

const classes = (list: string): string[] => list.split(' ')

describe('Road trip rail styles', () => {
  it('FE-ROADTRIP-RAILSTYLE-001: the marker column is exactly as wide as the disc that sits in it', () => {
    expect(RAIL_GRID).toEqual({ gridTemplateColumns: '28px minmax(0, 1fr)', columnGap: 10 })
    // size-7 matches the 28px reserved for the marker.
    expect(classes(DISC)).toEqual(expect.arrayContaining(['size-7', 'shrink-0', 'rounded-full']))
  })

  it('FE-ROADTRIP-RAILSTYLE-002: the line between stops is a gradient with an exact dash, not a dashed border', () => {
    expect(RAIL_DASH.width).toBe(1.5)
    expect(RAIL_DASH.backgroundImage).toBe('repeating-linear-gradient(var(--border-primary) 0 4px, transparent 4px 8px)')
    expect(RAIL_DASH).not.toHaveProperty('borderStyle')
  })

  it('FE-ROADTRIP-RAILSTYLE-003: captions are the eyebrow of the dialogs, and a day badge is the round pill of the day plan in a quiet tone at normal weight', () => {
    expect(classes(STAT_LABEL)).toEqual(expect.arrayContaining(['font-medium', 'text-content-muted']))
    expect(classes(DAY_BADGE)).toEqual(expect.arrayContaining(['rounded-full', 'min-h-6', 'font-normal', 'text-content-secondary']))
    expect(classes(DAY_BADGE)).not.toContain('font-semibold')
  })
})
