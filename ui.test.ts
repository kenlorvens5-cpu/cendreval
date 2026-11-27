import { describe, expect, it } from 'vitest'
import { formatBossHealthPercent } from '../src/ui/ui'

describe('boss health display', () => {
  it('shows small priest damage instead of rounding it back to full health', () => {
    expect(formatBossHealthPercent(99.8)).toBe('99.8 %')
    expect(formatBossHealthPercent(74.8)).toBe('74.8 %')
  })
})
