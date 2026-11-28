import type { CombatActionCommand, IncomingAttackWindow } from './combat-input'

export type EnemyCombatPhase = 'waiting' | 'telegraphing' | 'attacking' | 'recovering' | 'defeated'
export type EnemyHitKind = 'normal' | 'finisher' | 'counter'

/** Provisional timings and knight damage belong to the caller and can be tuned without code changes. */
export type EnemyCombatTuning = {
  telegraphMs: number
  attackMs: number
  recoveryMs: number
  parryWindowStartMs: number
  parryWindowEndMs: number
  knightHitDamage: number
  knightFinisherDamage: number
  counterDamage: number
}

export type EnemyCombatState = {
  readonly id: string
  readonly phase: EnemyCombatPhase
  readonly health: number
  readonly maxHealth: number
  readonly updatedAt: number
  readonly phaseStartedAt: number
  readonly phaseEndsAt: number | null
  /** Non-null only while the readable incoming attack is active. */
  readonly incomingAttackWindow: IncomingAttackWindow | null
  /** Last defensive resolution for the current attack, if any. */
  readonly incomingAttackResult: 'parried' | 'dodged' | 'hit' | 'interrupted' | 'countered' | null
}

export type CombatResolution = {
  state: EnemyCombatState
  status: 'resolved' | 'ignored' | 'rejected'
  reason: string
  /** The caller can pass this identifier to the existing persistent defeat rules. */
  defeatedEnemyId?: string
}

/** True when time moved an unanswered active strike beyond its attack phase. */
export function hasUnansweredAttackExpired(previous: EnemyCombatState, next: EnemyCombatState): boolean {
  return previous.phase === 'attacking'
    && previous.incomingAttackResult === null
    && next.incomingAttackResult === null
    && next.phase !== 'attacking'
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0
}

function assertTuning(tuning: EnemyCombatTuning): void {
  if (!isFiniteNonNegative(tuning.telegraphMs) || tuning.telegraphMs === 0
    || !isFiniteNonNegative(tuning.attackMs) || tuning.attackMs === 0
    || !isFiniteNonNegative(tuning.recoveryMs) || tuning.recoveryMs === 0
    || !isFiniteNonNegative(tuning.parryWindowStartMs)
    || !isFiniteNonNegative(tuning.parryWindowEndMs)
    || tuning.parryWindowStartMs > tuning.parryWindowEndMs
    || tuning.parryWindowEndMs > tuning.attackMs
    || !isFiniteNonNegative(tuning.knightHitDamage)
    || !isFiniteNonNegative(tuning.knightFinisherDamage)
    || !isFiniteNonNegative(tuning.counterDamage)) {
    throw new RangeError('Invalid enemy combat tuning')
  }
}

export function createEnemyCombatState(id: string, health: number, at = 0): EnemyCombatState {
  if (!id || !isFiniteNonNegative(health) || health === 0 || !Number.isFinite(at)) {
    throw new RangeError('An enemy requires an id, positive health, and a finite start time')
  }
  return {
    id,
    phase: 'waiting',
    health,
    maxHealth: health,
    updatedAt: at,
    phaseStartedAt: at,
    phaseEndsAt: null,
    incomingAttackWindow: null,
    incomingAttackResult: null,
  }
}

/** Starts a single telegraph; it does not invent or repeat an enemy attack pattern. */
export function beginEnemyTelegraph(state: EnemyCombatState, at: number, tuning: EnemyCombatTuning): EnemyCombatState {
  assertTuning(tuning)
  if (state.phase !== 'waiting' || !Number.isFinite(at) || at < state.updatedAt) return state
  return {
    ...state,
    phase: 'telegraphing',
    updatedAt: at,
    phaseStartedAt: at,
    phaseEndsAt: at + tuning.telegraphMs,
    incomingAttackWindow: null,
    incomingAttackResult: null,
  }
}

function enterAttacking(state: EnemyCombatState, startedAt: number, tuning: EnemyCombatTuning): EnemyCombatState {
  const endsAt = startedAt + tuning.attackMs
  return {
    ...state,
    phase: 'attacking',
    phaseStartedAt: startedAt,
    phaseEndsAt: endsAt,
    incomingAttackWindow: {
      startsAt: startedAt,
      endsAt,
      parryStartsAt: startedAt + tuning.parryWindowStartMs,
      parryEndsAt: startedAt + tuning.parryWindowEndMs,
    },
    incomingAttackResult: null,
  }
}

function enterRecovering(state: EnemyCombatState, startedAt: number, tuning: EnemyCombatTuning): EnemyCombatState {
  return {
    ...state,
    phase: 'recovering',
    phaseStartedAt: startedAt,
    phaseEndsAt: startedAt + tuning.recoveryMs,
    incomingAttackWindow: null,
  }
}

/** Pure temporal update; large steps may cross multiple phase boundaries. */
export function advanceEnemyCombat(state: EnemyCombatState, now: number, tuning: EnemyCombatTuning): EnemyCombatState {
  assertTuning(tuning)
  if (!Number.isFinite(now) || now < state.updatedAt || state.phase === 'defeated') return state

  let next: EnemyCombatState = { ...state, updatedAt: now }
  while (next.phaseEndsAt !== null && now >= next.phaseEndsAt) {
    const boundary = next.phaseEndsAt
    if (next.phase === 'telegraphing') {
      next = enterAttacking(next, boundary, tuning)
    } else if (next.phase === 'attacking') {
      next = enterRecovering(next, boundary, tuning)
    } else if (next.phase === 'recovering') {
      next = {
        ...next,
        phase: 'waiting',
        phaseStartedAt: boundary,
        phaseEndsAt: null,
        incomingAttackWindow: null,
        incomingAttackResult: null,
      }
    } else {
      break
    }
  }
  return next
}

function finishIncomingAttack(
  state: EnemyCombatState,
  at: number,
  result: 'parried' | 'dodged' | 'hit',
  tuning: EnemyCombatTuning,
): EnemyCombatState {
  return {
    ...enterRecovering(state, at, tuning),
    updatedAt: at,
    incomingAttackResult: result,
  }
}

function defeat(state: EnemyCombatState, at: number, health: number): EnemyCombatState {
  return {
    ...state,
    phase: 'defeated',
    health,
    phaseStartedAt: at,
    phaseEndsAt: null,
    incomingAttackWindow: null,
    incomingAttackResult: null,
  }
}

/**
 * Resolves typed touch commands against one enemy. The priest's persistent hit/luck rules stay in
 * the caller; this core only tracks attack timing, ordinary hits, the finisher and counter impact.
 */
export function resolveCombatCommand(
  state: EnemyCombatState,
  command: CombatActionCommand,
  tuning: EnemyCombatTuning,
): CombatResolution {
  assertTuning(tuning)
  if (!Number.isFinite(command.at) || command.at < state.updatedAt) {
    return { state, status: 'rejected', reason: 'invalid-command-time' }
  }
  const current = advanceEnemyCombat(state, command.at, tuning)
  if (current.phase === 'defeated') return { state: current, status: 'rejected', reason: 'enemy-defeated' }

  if (command.action === 'attack') {
    const hitKind: EnemyHitKind = command.hitKind ?? 'normal'
    if (current.phase === 'attacking') {
      return { state: current, status: 'rejected', reason: 'enemy-not-open-to-attack' }
    }
    if (hitKind === 'counter' && current.phase === 'telegraphing') {
      return { state: current, status: 'rejected', reason: 'counter-window-closed' }
    }

    const damage = hitKind === 'finisher'
      ? tuning.knightFinisherDamage
      : hitKind === 'counter'
        ? tuning.counterDamage
        : tuning.knightHitDamage
    const health = Math.max(0, current.health - damage)
    if (health === 0) {
      const defeated = defeat(current, command.at, 0)
      return { state: defeated, status: 'resolved', reason: 'enemy-defeated', defeatedEnemyId: current.id }
    }

    if (hitKind === 'finisher' && current.phase === 'telegraphing') {
      const interrupted = {
        ...enterRecovering({ ...current, health }, command.at, tuning),
        updatedAt: command.at,
        incomingAttackResult: 'interrupted' as const,
      }
      return { state: interrupted, status: 'resolved', reason: 'enemy-attack-interrupted' }
    }

    if (hitKind === 'counter') {
      const countered = {
        ...enterRecovering({ ...current, health }, command.at, tuning),
        updatedAt: command.at,
        incomingAttackResult: 'countered' as const,
      }
      return { state: countered, status: 'resolved', reason: 'counter-hit' }
    }

    if (hitKind === 'finisher') {
      const repelled = {
        ...enterRecovering({ ...current, health }, command.at, tuning),
        updatedAt: command.at,
        incomingAttackResult: null,
      }
      return { state: repelled, status: 'resolved', reason: 'enemy-knocked-back' }
    }

    return {
      state: { ...current, health },
      status: 'resolved',
      reason: 'enemy-hit',
    }
  }

  if (current.phase !== 'attacking' || !current.incomingAttackWindow) {
    return { state: current, status: 'ignored', reason: 'no-active-incoming-attack' }
  }

  const window = current.incomingAttackWindow
  if (command.at < window.startsAt || command.at >= window.endsAt) {
    return { state: current, status: 'ignored', reason: 'outside-incoming-attack-window' }
  }

  if (command.action === 'parry') {
    const timingSucceeds = command.at >= window.parryStartsAt && command.at <= window.parryEndsAt
    if (command.successful !== timingSucceeds) {
      return { state: current, status: 'rejected', reason: 'parry-timing-does-not-match-window' }
    }
    const result = timingSucceeds ? 'parried' : 'hit'
    return {
      state: finishIncomingAttack(current, command.at, result, tuning),
      status: 'resolved',
      reason: timingSucceeds ? 'parry-succeeded' : 'parry-missed',
    }
  }

  const perfectDodge = command.at >= window.parryStartsAt && command.at <= window.parryEndsAt
  return {
    state: finishIncomingAttack(current, command.at, 'dodged', tuning),
    status: 'resolved',
    reason: perfectDodge ? 'dodge-perfect' : 'dodge-succeeded',
  }
}
