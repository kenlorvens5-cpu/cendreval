/**
 * Réglages de la caméra isométrique. Les réglages de gameplay de la bêta vivent dans
 * `beta-tuning.ts`.
 */
export const DEFAULT_CONFIG = {
  camera: {
    distance: 6.4,
    follow: 10,
  },
} as const

type MutableConfig<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? MutableConfig<T[K]> : T[K] }
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
