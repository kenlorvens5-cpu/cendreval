import type { GestureDirection, RecognizedTouchGesture } from '../ui/gesture-recognizer'
import type { EnemyHitKind } from './combat-core'

export const COMBAT_ACTION_EVENT = 'cendreval:combat-action'
export const INCOMING_ATTACK_WINDOW_EVENT = 'cendreval:incoming-attack-window'

export type IncomingAttackWindow = {
  /** Target whose incoming strike currently has priority; absent only in pure core states/tests. */
  attackerId?: string
  /** Time interval in which the enemy attack is active, in the same performance-time clock as touch events. */
  startsAt: number
  endsAt: number
  /** Shared precise-defense interval used by successful parries and perfect dodges. */
  parryStartsAt: number
  parryEndsAt: number
}

export type CombatActionCommand =
  | { action: 'attack'; at: number; hitKind?: EnemyHitKind }
  | { action: 'parry'; at: number; successful: boolean; targetId?: string }
  | { action: 'dodge'; at: number; direction: GestureDirection; targetId?: string }

/** Routes neutral touch candidates to combat actions using the most imminent published threat. */
export class TouchCombatRouter {
  private incomingAttack: IncomingAttackWindow | null = null

  setIncomingAttackWindow(window: IncomingAttackWindow | null): boolean {
    if (window === null) {
      this.incomingAttack = null
      return true
    }
    const values = [window.startsAt, window.endsAt, window.parryStartsAt, window.parryEndsAt]
    if (!values.every(Number.isFinite)
      || window.startsAt > window.endsAt
      || window.parryStartsAt > window.parryEndsAt
      || window.parryStartsAt < window.startsAt
      || window.parryEndsAt > window.endsAt) return false
    this.incomingAttack = { ...window }
    return true
  }

  route(gesture: RecognizedTouchGesture): CombatActionCommand | null {
    const at = gesture.endedAt
    if (!Number.isFinite(at)) return null

    const activeWindow = this.incomingAttack
      && at >= this.incomingAttack.startsAt
      && at < this.incomingAttack.endsAt
      ? this.incomingAttack
      : null

    if (gesture.kind === 'swipe') {
      if (!gesture.direction) return null
      return {
        action: 'dodge',
        at,
        direction: gesture.direction,
        ...(activeWindow?.attackerId ? { targetId: activeWindow.attackerId } : {}),
      }
    }

    if (activeWindow) {
      const successful = at >= activeWindow.parryStartsAt && at <= activeWindow.parryEndsAt
      return {
        action: 'parry',
        at,
        successful,
        ...(activeWindow.attackerId ? { targetId: activeWindow.attackerId } : {}),
      }
    }
    return { action: 'attack', at }
  }
}
