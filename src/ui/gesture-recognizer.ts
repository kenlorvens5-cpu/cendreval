export type GestureDirection = 'right' | 'up-right' | 'up' | 'up-left' | 'left' | 'down-left' | 'down' | 'down-right'

export type RecognizedTouchGesture = {
  kind: 'tap' | 'swipe'
  pointerId: number
  direction?: GestureDirection
  startedAt: number
  endedAt: number
  startX: number
  startY: number
  endX: number
  endY: number
  deltaX: number
  deltaY: number
  distance: number
  durationMs: number
}

/** Technical starting thresholds only; they do not assign gestures to combat actions. */
export const TOUCH_GESTURE_THRESHOLDS = {
  tapMaxDurationMs: 260,
  tapMaxMovementPx: 10,
  swipeMinDistancePx: 48,
  swipeMaxDurationMs: 700,
} as const

type PointerTrack = { id: number; x: number; y: number; time: number; eligible: boolean }
type GestureTrack = PointerTrack & { maxExcursion: number }

const DIRECTIONS: GestureDirection[] = ['right', 'up-right', 'up', 'up-left', 'left', 'down-left', 'down', 'down-right']

/** Recognizes neutral touch candidates only. It deliberately does not map them to attack or dodge. */
export class TouchGestureRecognizer {
  private readonly pointers = new Map<number, GestureTrack | null>()

  get isMultiTouch(): boolean { return this.pointers.size > 1 }

  pointerDown(id: number, x: number, y: number, time: number, eligible: boolean): void {
    if (this.pointers.has(id)) return
    this.pointers.set(id, eligible ? { id, x, y, time, eligible, maxExcursion: 0 } : null)
  }

  pointerMove(id: number, x: number, y: number): void {
    const track = this.pointers.get(id)
    if (!track) return
    track.maxExcursion = Math.max(track.maxExcursion, Math.hypot(x - track.x, y - track.y))
  }

  pointerUp(id: number, x: number, y: number, time: number): RecognizedTouchGesture | null {
    if (!this.pointers.has(id)) return null
    const track = this.pointers.get(id) ?? null
    if (track) this.pointerMove(id, x, y)
    const result = track ? this.classify(track, x, y, time) : null
    this.pointers.delete(id)
    return result
  }

  pointerCancel(id: number): void {
    this.pointers.delete(id)
  }

  cancelAll(): void {
    this.pointers.clear()
  }

  private classify(track: GestureTrack, endX: number, endY: number, endTime: number): RecognizedTouchGesture | null {
    const durationMs = endTime - track.time
    if (!track.eligible || durationMs < 0 || durationMs > TOUCH_GESTURE_THRESHOLDS.swipeMaxDurationMs) return null

    const deltaX = endX - track.x
    const deltaY = endY - track.y
    const distance = Math.hypot(deltaX, deltaY)
    const base = {
      pointerId: track.id,
      startedAt: track.time,
      endedAt: endTime,
      startX: track.x,
      startY: track.y,
      endX,
      endY,
      deltaX,
      deltaY,
      distance,
      durationMs,
    }

    if (distance >= TOUCH_GESTURE_THRESHOLDS.swipeMinDistancePx) {
      const angle = Math.atan2(-deltaY, deltaX)
      const sector = (Math.round(angle / (Math.PI / 4)) + DIRECTIONS.length) % DIRECTIONS.length
      return { ...base, kind: 'swipe', direction: DIRECTIONS[sector] }
    }

    if (track.maxExcursion <= TOUCH_GESTURE_THRESHOLDS.tapMaxMovementPx && durationMs <= TOUCH_GESTURE_THRESHOLDS.tapMaxDurationMs) {
      return { ...base, kind: 'tap' }
    }
    return null
  }
}
