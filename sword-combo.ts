export type SwordComboStep = 0 | 1 | 2 | 3
export type SwordComboHit = 1 | 2 | 3

export type SwordComboState = {
  readonly step: SwordComboStep
  readonly lastTapAt: number | null
}

export type SwordComboResult = {
  state: SwordComboState
  hit: SwordComboHit
  onBeat: boolean
}

export function createSwordComboState(): SwordComboState {
  return { step: 0, lastTapAt: null }
}

/**
 * Applies the three-tap rhythm. A missed beat still produces a sword strike, but starts again
 * at hit one. Numerical cadence remains a caller-owned tuning choice.
 */
export function advanceSwordCombo(
  state: SwordComboState,
  at: number,
  beatMs: number,
  toleranceMs: number,
): SwordComboResult {
  if (!Number.isFinite(at) || !Number.isFinite(beatMs) || beatMs <= 0
    || !Number.isFinite(toleranceMs) || toleranceMs < 0 || toleranceMs >= beatMs) {
    throw new RangeError('Invalid sword-combo timing')
  }

  const elapsed = state.lastTapAt === null ? null : at - state.lastTapAt
  const onBeat = state.step > 0
    && state.step < 3
    && elapsed !== null
    && elapsed >= beatMs - toleranceMs
    && elapsed <= beatMs + toleranceMs
  const hit = (onBeat ? state.step + 1 : 1) as SwordComboHit
  return {
    state: { step: hit, lastTapAt: at },
    hit,
    onBeat,
  }
}
