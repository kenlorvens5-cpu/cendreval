import { describe, expect, it } from 'vitest'
import {
  advanceTime,
  areAllEnemiesDefeated,
  beginPriestFight,
  breakPot,
  canPray,
  createBetaState,
  defeatEnemy,
  endBetaAtWake,
  recordKnightHit,
  respawn,
  takeDamage,
} from '../src/game/rules'

describe('Cendreval beta rules', () => {
  it('starts the player in the deserted village with full health', () => {
    const state = createBetaState()
    expect(state.zone).toBe('village')
    expect(state.visitedZones).toEqual(['village'])
    expect(state.health).toBe(state.maxHealth)
    expect(state.phase).toBe('exploration')
  })

  it('starts health regeneration only after five seconds without damage', () => {
    const hurt = { ...takeDamage(createBetaState(), 20), health: 60 }
    expect(advanceTime(hurt, 4, 10).health).toBe(60)
    expect(advanceTime({ ...hurt, secondsSinceDamage: 4 }, 2, 10).health).toBe(70)
  })

  it('does not regenerate while enemies remain nearby', () => {
    const hurt = { ...takeDamage(createBetaState(), 20), health: 60, secondsSinceDamage: 8, nearbyEnemies: 1 }
    expect(advanceTime(hurt, 1, 10).health).toBe(60)
  })

  it('breaks each pot once and caps healing at maximum health', () => {
    const damaged = { ...takeDamage(createBetaState(), 30), health: 80 }
    const first = breakPot(damaged, 'village-pot-1', 40)
    expect(first.broken).toBe(true)
    expect(first.state.health).toBe(100)
    const second = breakPot(first.state, 'village-pot-1', 40)
    expect(second.broken).toBe(false)
    expect(second.state.health).toBe(100)
  })

  it('respawns at full health while keeping defeated enemies and broken pots', () => {
    let state = defeatEnemy(createBetaState(), 'infected-animal-1')
    state = breakPot(state, 'pot-1', 10).state
    state = takeDamage(state, 100)
    const revived = respawn(state)
    expect(revived.health).toBe(revived.maxHealth)
    expect(revived.respawnCount).toBe(1)
    expect(revived.defeatedEnemyIds).toEqual(['infected-animal-1'])
    expect(revived.brokenPotIds).toEqual(['pot-1'])
  })

  it('keeps the village-to-woods passage locked until every village beast is defeated', () => {
    const villageBeastIds = ['square-beast', 'village-beast']
    const initial = createBetaState()
    expect(areAllEnemiesDefeated(initial, villageBeastIds)).toBe(false)

    const afterFirst = defeatEnemy(initial, villageBeastIds[0])
    expect(areAllEnemiesDefeated(afterFirst, villageBeastIds)).toBe(false)

    const afterAll = defeatEnemy(afterFirst, villageBeastIds[1])
    expect(areAllEnemiesDefeated(afterAll, villageBeastIds)).toBe(true)
  })

  it('allows prayer only five seconds after nearby combat ends', () => {
    const state = createBetaState()
    expect(canPray(state, 4.99)).toBe(false)
    expect(canPray(state, 5)).toBe(true)
    expect(canPray({ ...state, nearbyEnemies: 1 }, 20)).toBe(false)
  })

  it('applies the 1% priest chance on each hit and locks the outcome after a lucky hit', () => {
    const boss = beginPriestFight(createBetaState())
    const ordinary = recordKnightHit(boss, 0.02)
    expect(ordinary.luckyHit).toBe(false)
    expect(ordinary.state.priestHealth).toBe(boss.priestMaxHealth)
    const lucky = recordKnightHit(ordinary.state, 0.009)
    expect(lucky.luckyHit).toBe(true)
    expect(lucky.state.priestHealth).toBe(75)
    expect(lucky.state.priestAggressive).toBe(true)
    expect(lucky.state.forcedDefeat).toBe(true)
    expect(recordKnightHit(lucky.state, 0).luckyHit).toBe(false)
  })

  it('ends the beta at the wake without starting the next part', () => {
    const state = endBetaAtWake(createBetaState())
    expect(state.phase).toBe('wake')
    expect(advanceTime(state, 10, 10)).toBe(state)
  })
})
