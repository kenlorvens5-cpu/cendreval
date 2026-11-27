export type ZoneId = 'village' | 'woods' | 'church' | 'catacombs'
export type BetaPhase = 'exploration' | 'priest' | 'wake'

export type BetaState = {
  phase: BetaPhase
  zone: ZoneId
  visitedZones: ZoneId[]
  health: number
  maxHealth: number
  secondsSinceDamage: number
  elapsed: number
  impurity: number
  nearbyEnemies: number
  defeatedEnemyIds: string[]
  brokenPotIds: string[]
  respawnCount: number
  priestHealth: number
  priestMaxHealth: number
  priestAggressive: boolean
  forcedDefeat: boolean
}

export const HEALTH_REGEN_DELAY = 5
export const PRIEST_LUCKY_HIT_CHANCE = 0.01
export const PRIEST_LUCKY_HIT_FRACTION = 0.25

export function createBetaState(): BetaState {
  return {
    phase: 'exploration',
    zone: 'village',
    visitedZones: ['village'],
    health: 100,
    maxHealth: 100,
    secondsSinceDamage: 0,
    elapsed: 0,
    impurity: 0,
    nearbyEnemies: 0,
    defeatedEnemyIds: [],
    brokenPotIds: [],
    respawnCount: 0,
    priestHealth: 100,
    priestMaxHealth: 100,
    priestAggressive: false,
    forcedDefeat: false,
  }
}

/** Pure time update. `regenPerSecond` is deliberately supplied by the caller; its tuning remains open. */
export function advanceTime(state: BetaState, dt: number, regenPerSecond: number): BetaState {
  const step = Math.max(0, dt)
  if (step === 0 || state.phase === 'wake') return state
  const elapsedAfterDamage = state.secondsSinceDamage + step
  const regenStart = Math.max(0, HEALTH_REGEN_DELAY - state.secondsSinceDamage)
  const regenSeconds = state.nearbyEnemies === 0 ? Math.max(0, step - regenStart) : 0
  const healed = Math.max(0, regenPerSecond) * regenSeconds
  return {
    ...state,
    elapsed: state.elapsed + step,
    secondsSinceDamage: elapsedAfterDamage,
    health: Math.min(state.maxHealth, state.health + healed),
  }
}

export function takeDamage(state: BetaState, amount: number): BetaState {
  if (state.phase === 'wake') return state
  return {
    ...state,
    health: Math.max(0, state.health - Math.max(0, amount)),
    secondsSinceDamage: 0,
  }
}

export function heal(state: BetaState, amount: number): BetaState {
  if (state.phase === 'wake') return state
  return { ...state, health: Math.min(state.maxHealth, state.health + Math.max(0, amount)) }
}

/** A broken pot remains broken; its healing amount is provided by the still-open gameplay tuning. */
export function breakPot(state: BetaState, id: string, healing: number): { state: BetaState; broken: boolean } {
  if (state.brokenPotIds.includes(id)) return { state, broken: false }
  return {
    state: { ...heal(state, healing), brokenPotIds: [...state.brokenPotIds, id] },
    broken: true,
  }
}

/** Defeated enemies persist in the world across a nearby respawn. */
export function defeatEnemy(state: BetaState, id: string): BetaState {
  return state.defeatedEnemyIds.includes(id)
    ? state
    : { ...state, defeatedEnemyIds: [...state.defeatedEnemyIds, id] }
}

/** Return true when every required enemy has been defeated. */
export function areAllEnemiesDefeated(state: BetaState, enemyIds: readonly string[]): boolean {
  return enemyIds.every(id => state.defeatedEnemyIds.includes(id))
}

/** Respawn restores full health without resetting enemy or pot state. */
export function respawn(state: BetaState): BetaState {
  return {
    ...state,
    health: state.maxHealth,
    secondsSinceDamage: 0,
    respawnCount: state.respawnCount + 1,
  }
}

export function enterZone(state: BetaState, zone: ZoneId): BetaState {
  const visitedZones = state.visitedZones.includes(zone) ? state.visitedZones : [...state.visitedZones, zone]
  return { ...state, zone, visitedZones }
}

/** Keep impurity as a hidden normalized state; the finished presentation is not a numeric HUD bar. */
export function changeImpurity(state: BetaState, delta: number): BetaState {
  return { ...state, impurity: Math.min(1, Math.max(0, state.impurity + delta)) }
}

export function canPray(state: BetaState, secondsSinceNearbyCombatEnded: number): boolean {
  return state.phase === 'exploration' && state.nearbyEnemies === 0 && secondsSinceNearbyCombatEnded >= HEALTH_REGEN_DELAY
}

export function beginPriestFight(state: BetaState): BetaState {
  return { ...state, phase: 'priest', priestHealth: state.priestMaxHealth, priestAggressive: false, forcedDefeat: false }
}

/** Applies the user's 1% chance independently to each knight hit on the priest. */
export function recordKnightHit(state: BetaState, roll: number): { state: BetaState; luckyHit: boolean } {
  if (state.phase !== 'priest' || state.forcedDefeat) return { state, luckyHit: false }
  const luckyHit = roll >= 0 && roll < PRIEST_LUCKY_HIT_CHANCE
  if (!luckyHit) return { state, luckyHit: false }
  return {
    state: {
      ...state,
      priestHealth: Math.max(0, state.priestHealth - state.priestMaxHealth * PRIEST_LUCKY_HIT_FRACTION),
      priestAggressive: true,
      forcedDefeat: true,
    },
    luckyHit: true,
  }
}

export function endBetaAtWake(state: BetaState): BetaState {
  return { ...state, phase: 'wake' }
}
