import { describe, expect, it } from 'vitest'
import {
  getZonePassage,
  isValidZoneDestination,
  ZONE_CATALOG,
  ZONE_LINKS,
  ZONE_ORDER,
} from '../src/game/zone-catalog'

describe('zone catalog', () => {
  it('defines the village as the starting zone and orders the route village → woods → church → catacombs', () => {
    expect(ZONE_ORDER).toEqual(['village', 'woods', 'church', 'catacombs'])
    expect(ZONE_CATALOG.village.isStartingZone).toBe(true)
    expect(Object.values(ZONE_CATALOG).filter((zone) => zone.isStartingZone).map((zone) => zone.id))
      .toEqual(['village'])
  })

  it('connects each successive pair in route order', () => {
    expect(ZONE_LINKS).toEqual([
      { from: 'village', to: 'woods' },
      { from: 'woods', to: 'church' },
      { from: 'church', to: 'catacombs' },
    ])

    for (let index = 0; index < ZONE_ORDER.length - 1; index += 1) {
      const from = ZONE_ORDER[index]
      const to = ZONE_ORDER[index + 1]
      expect(getZonePassage(from, to)).toMatchObject({ direction: 'forward' })
    }
  })

  it('allows revisiting the preceding zone using the return direction', () => {
    for (let index = 0; index < ZONE_LINKS.length; index += 1) {
      const link = ZONE_LINKS[index]
      expect(getZonePassage(link.to, link.from)).toEqual({ link, direction: 'return' })
    }
  })

  it('accepts known destinations and rejects invalid or non-adjacent passages', () => {
    expect(isValidZoneDestination('village')).toBe(true)
    expect(isValidZoneDestination('catacombs')).toBe(true)
    expect(isValidZoneDestination('crypt')).toBe(false)
    expect(isValidZoneDestination(null)).toBe(false)
    expect(isValidZoneDestination(42)).toBe(false)

    expect(getZonePassage('village', 'catacombs')).toBeNull()
    expect(getZonePassage('village', 'not-a-zone')).toBeNull()
    expect(getZonePassage(undefined, 'woods')).toBeNull()
    expect(getZonePassage('church', 'church')).toBeNull()
  })
})
