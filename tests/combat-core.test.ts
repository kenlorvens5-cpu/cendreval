import { describe, expect, it } from 'vitest'
import {
  advanceEnemyCombat,
  beginEnemyTelegraph,
  createEnemyCombatState,
  hasUnansweredAttackExpired,
  resolveCombatCommand,
  type EnemyCombatState,
  type EnemyCombatTuning,
} from '../src/game/combat-core'

const tuning: EnemyCombatTuning = {
  telegraphMs: 100,
  attackMs: 80,
  recoveryMs: 120,
  parryWindowStartMs: 20,
  parryWindowEndMs: 40,
  knightHitDamage: 3,
  knightFinisherDamage: 6,
  counterDamage: 7,
}

function telegraphing(health = 9): EnemyCombatState {
  return beginEnemyTelegraph(createEnemyCombatState('beast-1', health), 0, tuning)
}

function attacking(health = 9): EnemyCombatState {
  return advanceEnemyCombat(telegraphing(health), 100, tuning)
}

describe('pure enemy combat core', () => {
  it('advances through waiting, telegraphing, attacking, recovery, then waiting and closes the window', () => {
    const waiting = createEnemyCombatState('beast-1', 9)
    expect(waiting.phase).toBe('waiting')

    const telegraph = beginEnemyTelegraph(waiting, 0, tuning)
    expect(telegraph.phase).toBe('telegraphing')
    expect(telegraph.incomingAttackWindow).toBeNull()
    expect(advanceEnemyCombat(telegraph, 99, tuning).phase).toBe('telegraphing')

    const attack = advanceEnemyCombat(telegraph, 100, tuning)
    expect(attack.phase).toBe('attacking')
    expect(attack.incomingAttackWindow).toEqual({
      startsAt: 100,
      endsAt: 180,
      parryStartsAt: 120,
      parryEndsAt: 140,
    })

    const recovery = advanceEnemyCombat(attack, 180, tuning)
    expect(recovery.phase).toBe('recovering')
    expect(recovery.incomingAttackWindow).toBeNull()
    expect(advanceEnemyCombat(recovery, 300, tuning).phase).toBe('waiting')
  })

  it('opens a readable attack window on the configured timing, and succeeds on a correctly timed parry', () => {
    const result = resolveCombatCommand(attacking(), { action: 'parry', at: 130, successful: true }, tuning)
    expect(result.status).toBe('resolved')
    expect(result.reason).toBe('parry-succeeded')
    expect(result.state.phase).toBe('recovering')
    expect(result.state.incomingAttackResult).toBe('parried')
    expect(result.state.incomingAttackWindow).toBeNull()
  })

  it('marks an unanswered strike as expired even when one update crosses recovery, but not after a successful defense', () => {
    const attack = attacking()
    const skippedRecovery = advanceEnemyCombat(attack, 300, tuning)
    expect(skippedRecovery.phase).toBe('waiting')
    expect(hasUnansweredAttackExpired(attack, skippedRecovery)).toBe(true)

    const parried = resolveCombatCommand(attack, { action: 'parry', at: 130, successful: true }, tuning)
    expect(hasUnansweredAttackExpired(attack, parried.state)).toBe(false)
  })

  it('resolves a mistimed parry as a miss and leaves the incoming hit visible to the caller', () => {
    const result = resolveCombatCommand(attacking(), { action: 'parry', at: 110, successful: false }, tuning)
    expect(result.status).toBe('resolved')
    expect(result.reason).toBe('parry-missed')
    expect(result.state.phase).toBe('recovering')
    expect(result.state.incomingAttackResult).toBe('hit')
  })

  it('rejects a parry flag that disagrees with the configured parry timing', () => {
    const result = resolveCombatCommand(attacking(), { action: 'parry', at: 130, successful: false }, tuning)
    expect(result.status).toBe('rejected')
    expect(result.reason).toBe('parry-timing-does-not-match-window')
    expect(result.state.phase).toBe('attacking')
  })

  it('treats dodge as an action that avoids the active incoming attack', () => {
    const result = resolveCombatCommand(attacking(), { action: 'dodge', at: 125, direction: 'left' }, tuning)
    expect(result.status).toBe('resolved')
    expect(result.reason).toBe('dodge-perfect')
    expect(result.state.incomingAttackResult).toBe('dodged')
    expect(result.state.phase).toBe('recovering')
    expect(result.state.incomingAttackWindow).toBeNull()
  })

  it('accepts attacks in waiting/recovery, defeats the beast, and keeps defeat terminal for persistence', () => {
    const recovery = advanceEnemyCombat(attacking(3), 180, tuning)
    const result = resolveCombatCommand(recovery, { action: 'attack', at: 181 }, tuning)
    expect(result.status).toBe('resolved')
    expect(result.state.phase).toBe('defeated')
    expect(result.state.health).toBe(0)
    expect(result.defeatedEnemyId).toBe('beast-1')
    expect(advanceEnemyCombat(result.state, 1000, tuning).phase).toBe('defeated')
    expect(resolveCombatCommand(result.state, { action: 'attack', at: 1001 }, tuning).status).toBe('rejected')
  })

  it('lets only the third strike interrupt a telegraphed leap and applies its stronger damage', () => {
    const telegraph = telegraphing(12)
    const first = resolveCombatCommand(telegraph, { action: 'attack', at: 10, hitKind: 'normal' }, tuning)
    expect(first.state.phase).toBe('telegraphing')
    expect(first.state.health).toBe(9)

    const finisher = resolveCombatCommand(first.state, { action: 'attack', at: 20, hitKind: 'finisher' }, tuning)
    expect(finisher.status).toBe('resolved')
    expect(finisher.reason).toBe('enemy-attack-interrupted')
    expect(finisher.state.phase).toBe('recovering')
    expect(finisher.state.health).toBe(3)
  })

  it('resolves a manual counter hit during the target enemy recovery', () => {
    const parried = resolveCombatCommand(attacking(), { action: 'parry', at: 130, successful: true }, tuning).state
    const counter = resolveCombatCommand(parried, { action: 'attack', at: 131, hitKind: 'counter' }, tuning)
    expect(counter.status).toBe('resolved')
    expect(counter.reason).toBe('counter-hit')
    expect(counter.state.health).toBe(2)
    expect(counter.state.phase).toBe('recovering')
    expect(counter.state.incomingAttackResult).toBe('countered')
  })

  it('allows ordinary hits during a telegraph without interrupting it, and ignores defense without an active attack', () => {
    const telegraph = telegraphing()
    const hit = resolveCombatCommand(telegraph, { action: 'attack', at: 50, hitKind: 'normal' }, tuning)
    expect(hit.status).toBe('resolved')
    expect(hit.state.phase).toBe('telegraphing')
    expect(resolveCombatCommand(createEnemyCombatState('beast-1', 9), {
      action: 'dodge', at: 1, direction: 'up',
    }, tuning).status).toBe('ignored')
    expect(resolveCombatCommand(attacking(), { action: 'attack', at: 110 }, tuning).status).toBe('rejected')
  })

  it('ignores defense commands outside the active attack window and rejects backwards time', () => {
    const active = attacking()
    expect(resolveCombatCommand(active, { action: 'dodge', at: 180, direction: 'right' }, tuning).status).toBe('ignored')
    expect(resolveCombatCommand(active, { action: 'attack', at: 99 }, tuning)).toMatchObject({
      status: 'rejected',
      reason: 'invalid-command-time',
      state: active,
    })
  })
})
