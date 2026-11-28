/** Narrative zone identifiers for the village-to-catacombs route. */
export const ZONE_IDS = ['village', 'woods', 'church', 'catacombs'] as const

export type ZoneId = (typeof ZONE_IDS)[number]

/**
 * Narrative-only zone descriptions. The catalog deliberately contains no final art direction,
 * collision data, or claims that playable transition triggers already exist.
 */
export const ZONE_CATALOG = {
  village: {
    id: 'village',
    name: 'Village',
    description: 'La place du village est le point de départ.',
    isStartingZone: true,
  },
  woods: {
    id: 'woods',
    name: 'Bois',
    description: 'Des traces conduisent du village vers les bois.',
    isStartingZone: false,
  },
  church: {
    id: 'church',
    name: 'Église',
    description: 'Les traces poursuivent leur chemin des bois vers l’église.',
    isStartingZone: false,
  },
  catacombs: {
    id: 'catacombs',
    name: 'Catacombes',
    description: 'Les traces conduisent de l’église aux catacombes.',
    isStartingZone: false,
  },
} as const satisfies Record<ZoneId, {
  id: ZoneId
  name: string
  description: string
  isStartingZone: boolean
}>

/** The canonical order of progression; all adjacent zones are connected in both directions. */
export const ZONE_ORDER: readonly ZoneId[] = ZONE_IDS

/** One undirected connection for each successive pair in the route. */
export const ZONE_LINKS = [
  { from: 'village', to: 'woods' },
  { from: 'woods', to: 'church' },
  { from: 'church', to: 'catacombs' },
] as const satisfies readonly { from: ZoneId; to: ZoneId }[]

export type PassageDirection = 'forward' | 'return'

export type ZonePassage = {
  /** The canonical route edge, always stored in progression order. */
  link: (typeof ZONE_LINKS)[number]
  /** forward follows village → catacombs; return revisits the preceding zone. */
  direction: PassageDirection
}

/** Return whether a runtime value names a zone that may be used as a destination. */
export function isValidZoneDestination(destination: unknown): destination is ZoneId {
  return typeof destination === 'string' && (ZONE_IDS as readonly string[]).includes(destination)
}

/**
 * Resolve a direct passage between two valid zones. Adjacent route zones are revisitable in
 * either direction; unrelated zones and invalid identifiers have no direct passage.
 */
export function getZonePassage(from: unknown, to: unknown): ZonePassage | null {
  if (!isValidZoneDestination(from) || !isValidZoneDestination(to) || from === to) return null

  const link = ZONE_LINKS.find((candidate) =>
    (candidate.from === from && candidate.to === to) ||
    (candidate.from === to && candidate.to === from),
  )
  if (!link) return null

  return {
    link,
    direction: link.from === from ? 'forward' : 'return',
  }
}
