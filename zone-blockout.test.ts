import { describe, expect, it } from 'vitest'
import { ZONE_IDS, getZonePassage } from '../src/game/zone-catalog'
import { buildZoneBlockout } from '../src/game/zone-blockout'

describe('zone blockout scaffolding', () => {
  it('builds a traversable scene with an entry point for every catalogued zone', () => {
    for (const id of ZONE_IDS) {
      const scene = buildZoneBlockout(id)
      expect(scene.group.name).toBe(`zone-${id}`)
      expect(scene.entry.x).toBeGreaterThanOrEqual(scene.bounds.minX)
      expect(scene.entry.x).toBeLessThanOrEqual(scene.bounds.maxX)
      expect(scene.entry.z).toBeGreaterThanOrEqual(scene.bounds.minZ)
      expect(scene.entry.z).toBeLessThanOrEqual(scene.bounds.maxZ)
      expect(scene.enemies.every(enemy => enemy.position.x >= scene.bounds.minX && enemy.position.x <= scene.bounds.maxX)).toBe(true)
      expect(scene.pots.every(pot => pot.position.z >= scene.bounds.minZ && pot.position.z <= scene.bounds.maxZ)).toBe(true)
    }
  })

  it('places 25 village beasts in six progressive groups, starting on the neighboring street', () => {
    const village = buildZoneBlockout('village')
    const beasts = village.enemies.filter(enemy => enemy.kind === 'beast')
    const waves = [...new Set(beasts.map(enemy => enemy.wave))]
      .sort((a, b) => a - b)
      .map(wave => beasts.filter(enemy => enemy.wave === wave))

    expect(beasts).toHaveLength(25)
    expect(new Set(beasts.map(enemy => enemy.id)).size).toBe(25)
    expect(waves.map(wave => wave.length)).toEqual([4, 4, 4, 4, 4, 5])
    expect(village.group.getObjectByName('village-neighboring-street')).toBeDefined()
    expect(waves[0]!.every(enemy => enemy.position.x > 4.8 && Math.abs(enemy.position.z) < 1.6)).toBe(true)
  })

  it('only exposes bidirectional thresholds between directly linked places', () => {
    for (const from of ZONE_IDS) {
      const scene = buildZoneBlockout(from)
      for (const exit of scene.exits) {
        expect(getZonePassage(from, exit.destination)).not.toBeNull()
        const reverse = buildZoneBlockout(exit.destination)
        expect(reverse.exits.some(candidate => candidate.destination === from)).toBe(true)
      }
    }
    expect(buildZoneBlockout('village').exits.map(exit => exit.destination)).toEqual(['woods'])
  })
})
