import type { Group, Object3D } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { BETA_TUNING } from '../src/game/beta-tuning'
import {
  advanceEnemyCombat,
  beginEnemyTelegraph,
  createEnemyCombatState,
  resolveCombatCommand,
  type EnemyCombatState,
} from '../src/game/combat-core'
import { Game } from '../src/game/game'
import { beginPriestFight } from '../src/game/rules'
import { buildZoneBlockout } from '../src/game/zone-blockout'
import type { SwordComboState } from '../src/game/sword-combo'

type GameCombatInternals = {
  priest: Group
  priestHealthBar: Group
  priestCombat: EnemyCombatState | null
  combo: SwordComboState
  counterOpportunities: Map<string, number>
  enemies: { root: Object3D }[]
  pots: { root: Object3D }[]
}

function createPriestFight(): { game: Game; internals: GameCombatInternals } {
  const renderer = { canvas: {} as HTMLCanvasElement } as unknown as Renderer
  const input = { endFrame: () => undefined } as unknown as Input
  const game = new Game(renderer, input)
  game.start()
  game.state = beginPriestFight({ ...game.state, zone: 'catacombs' })
  const internals = game as unknown as GameCombatInternals
  internals.enemies.forEach(enemy => { enemy.root.visible = false })
  internals.pots.forEach(pot => { pot.root.visible = false })
  internals.priest.position.set(0, 0, 0)
  internals.priestHealthBar.position.set(0, 0.1, 0)
  game.player.position.set(0, 0, 1)
  return { game, internals }
}

function telegraphingPriest(): EnemyCombatState {
  return beginEnemyTelegraph(
    createEnemyCombatState('priest', 1000),
    0,
    BETA_TUNING.priest.combat,
  )
}

afterEach(() => vi.restoreAllMocks())

describe('priest fight hit integration', () => {
  it('applies finisher damage and rolls the 1% chance when the third combo hit interrupts a telegraph', () => {
    const { game, internals } = createPriestFight()
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const at = 100
    internals.priestCombat = telegraphingPriest()
    internals.combo = {
      step: 2,
      lastTapAt: at - BETA_TUNING.player.comboBeatMs,
    }
    const initialPriestPosition = internals.priest.position.clone()
    const initialHealthBarPosition = internals.priestHealthBar.position.clone()

    game.handleCombatAction({ action: 'attack', at })

    expect(game.state.priestHealth).toBe(100 - BETA_TUNING.priest.finisherHitPercent)
    expect(internals.priestCombat?.phase).toBe('recovering')
    expect(internals.priestCombat?.incomingAttackResult).toBe('interrupted')
    expect(internals.priest.position.distanceTo(initialPriestPosition)).toBeCloseTo(BETA_TUNING.enemy.knockbackDistance)
    const displacement = internals.priest.position.clone().sub(initialPriestPosition)
    expect(internals.priestHealthBar.position.distanceTo(initialHealthBarPosition.add(displacement))).toBeCloseTo(0)
    expect(random).toHaveBeenCalledTimes(1)

    game.start()
    const priestSpawn = buildZoneBlockout('catacombs').priestPosition!
    const expectedHealthBarPosition = priestSpawn.clone()
    expectedHealthBarPosition.y += 0.1
    expect(internals.priest.position.distanceTo(priestSpawn)).toBeCloseTo(0)
    expect(internals.priestHealthBar.position.distanceTo(expectedHealthBarPosition)).toBeCloseTo(0)
  })

  it('applies counter damage and rolls the 1% chance after a perfectly timed parry', () => {
    const { game, internals } = createPriestFight()
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const attacking = advanceEnemyCombat(telegraphingPriest(), BETA_TUNING.priest.combat.telegraphMs, BETA_TUNING.priest.combat)
    const parryAt = attacking.incomingAttackWindow!.parryStartsAt
    const parried = resolveCombatCommand(
      attacking,
      { action: 'parry', at: parryAt, successful: true },
      BETA_TUNING.priest.combat,
    )
    internals.priestCombat = parried.state
    const counterAt = parryAt + 1
    internals.counterOpportunities.set('priest', counterAt + BETA_TUNING.enemy.counterOpportunityMs)
    const initialPriestPosition = internals.priest.position.clone()

    game.handleCombatAction({ action: 'attack', at: counterAt })

    expect(game.state.priestHealth).toBe(100 - BETA_TUNING.priest.counterHitPercent)
    expect(internals.priestCombat?.phase).toBe('recovering')
    expect(internals.priestCombat?.incomingAttackResult).toBe('countered')
    expect(internals.priest.position.distanceTo(initialPriestPosition)).toBeCloseTo(BETA_TUNING.enemy.knockbackDistance)
    expect(random).toHaveBeenCalledTimes(1)
  })
})
