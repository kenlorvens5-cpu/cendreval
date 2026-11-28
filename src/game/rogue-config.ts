export const DEFAULT_ROGUE_CONFIG = {
  rooms: 4,
  player: {
    speed: 6.2,
    dashSpeed: 19,
    dashDuration: 0.18,
    dashCooldown: 0.82,
    health: 4,
    invulnerability: 0.72,
  },
  combat: {
    attackDamage: 1,
    attackRange: 2.15,
    attackCooldown: 0.34,
    enemyHealth: 2,
    enemySpeed: 2.15,
    enemyReach: 1.15,
    bossHealth: 16,
    bossSpeed: 1.45,
    bossReach: 2.1,
  },
  arena: { halfWidth: 9, halfDepth: 7 },
} as const

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? Mutable<T[K]> : T[K] }
export const ROGUE_CONFIG: Mutable<typeof DEFAULT_ROGUE_CONFIG> = structuredClone(DEFAULT_ROGUE_CONFIG)
