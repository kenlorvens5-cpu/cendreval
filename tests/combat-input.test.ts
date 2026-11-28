import { describe, expect, it } from 'vitest'
import { TouchCombatRouter, type IncomingAttackWindow } from '../src/game/combat-input'
import type { RecognizedTouchGesture } from '../src/ui/gesture-recognizer'

const attackWindow: IncomingAttackWindow = {
  startsAt: 1000,
  endsAt: 1600,
  parryStartsAt: 1280,
  parryEndsAt: 1380,
}

function tap(endedAt: number): RecognizedTouchGesture {
  return {
    kind: 'tap', pointerId: 1, startX: 300, startY: 180, endX: 302, endY: 181,
    deltaX: 2, deltaY: 1, distance: Math.hypot(2, 1), durationMs: 140, startedAt: endedAt - 140, endedAt,
  }
}

function swipe(endedAt: number, direction: RecognizedTouchGesture['direction'] = 'left'): RecognizedTouchGesture {
  return {
    kind: 'swipe', pointerId: 2, direction, startX: 300, startY: 180, endX: 240, endY: 180,
    deltaX: -60, deltaY: 0, distance: 60, durationMs: 180, startedAt: endedAt - 180, endedAt,
  }
}

describe('touch-to-combat routing', () => {
  it('routes a tap outside an enemy attack window to attack', () => {
    const router = new TouchCombatRouter()
    router.setIncomingAttackWindow(attackWindow)
    expect(router.route(tap(900))).toEqual({ action: 'attack', at: 900 })
    expect(router.route(tap(1700))).toEqual({ action: 'attack', at: 1700 })
  })

  it('routes a tap during an enemy attack window to a timed parry attempt', () => {
    const router = new TouchCombatRouter()
    router.setIncomingAttackWindow(attackWindow)
    expect(router.route(tap(1330))).toEqual({ action: 'parry', at: 1330, successful: true })
    expect(router.route(tap(1200))).toEqual({ action: 'parry', at: 1200, successful: false })
    expect(router.route(tap(1500))).toEqual({ action: 'parry', at: 1500, successful: false })
  })

  it('routes a swipe to dodge and preserves its direction', () => {
    const router = new TouchCombatRouter()
    expect(router.route(swipe(1050, 'up-left'))).toEqual({ action: 'dodge', at: 1050, direction: 'up-left' })
  })

  it('keeps the published attacker identity on both parry and dodge commands', () => {
    const router = new TouchCombatRouter()
    router.setIncomingAttackWindow({ ...attackWindow, attackerId: 'beast-second' })
    expect(router.route(tap(1330))).toMatchObject({ action: 'parry', targetId: 'beast-second' })
    expect(router.route(swipe(1330))).toMatchObject({ action: 'dodge', targetId: 'beast-second' })
  })

  it('requires the source attack pattern to provide a valid timing window', () => {
    const router = new TouchCombatRouter()
    expect(router.setIncomingAttackWindow({ ...attackWindow, parryStartsAt: 900 })).toBe(false)
    expect(router.route(tap(1330))).toEqual({ action: 'attack', at: 1330 })
  })

  it('clears the contextual parry window when the attack ends', () => {
    const router = new TouchCombatRouter()
    router.setIncomingAttackWindow(attackWindow)
    router.setIncomingAttackWindow(null)
    expect(router.route(tap(1330))).toEqual({ action: 'attack', at: 1330 })
  })
})
