import type { Input } from '../engine/input'
import { TouchGestureRecognizer, type RecognizedTouchGesture } from './gesture-recognizer'

export const TOUCH_GESTURE_EVENT = 'cendreval:touch-gesture'
const JOYSTICK_ZONE_RATIO = 0.48
const JOYSTICK_RADIUS = 54
const GUARD_HOLD_MS = 160
const GUARD_DRIFT_CANCEL_PX = 25
const EXCLUDED_TARGETS = 'button, a, input, textarea, select, [role="button"], [data-no-gesture]'

/** Left-side joystick plus neutral right-side gesture recognition for the beta. */
export class TouchControls {
  private joystickPointerId: number | null = null
  private combatPointerId: number | null = null
  private guardTimer: number | null = null
  private guardTriggered = false
  private guardActive = false
  private readonly guardKeys = new Set<string>()
  private combatOrigin = { x: 0, y: 0 }
  private origin = { x: 0, y: 0 }
  private readonly stick: HTMLElement
  private readonly knob: HTMLElement
  private readonly canvas: HTMLCanvasElement
  private readonly recognizer = new TouchGestureRecognizer()
  private readonly listeners: Array<() => void> = []

  constructor(
    root: HTMLElement,
    private readonly input: Input,
    private readonly active: () => boolean,
    private readonly onGuard: (guarding: boolean) => void = () => undefined,
  ) {
    const layer = root.querySelector<HTMLElement>('.touch')!
    this.stick = layer.querySelector<HTMLElement>('.touch-stick')!
    this.knob = this.stick.querySelector<HTMLElement>('i')!
    this.canvas = document.querySelector<HTMLCanvasElement>('#game')!

    const enableTouch = () => document.body.classList.add('has-touch')
    if (matchMedia('(pointer: coarse)').matches) enableTouch()

    this.listen(window, 'pointerdown', event => {
      if (event.pointerType !== 'touch') return
      enableTouch()
      this.input.method = 'touch'

      const onCanvas = event.target === this.canvas
      const leftZone = event.clientX <= window.innerWidth * JOYSTICK_ZONE_RATIO
      const eligibleGesture = this.active() && onCanvas && !leftZone && this.combatPointerId === null && !this.isInteractive(event)
      this.recognizer.pointerDown(event.pointerId, event.clientX, event.clientY, event.timeStamp, eligibleGesture)
      if (eligibleGesture) this.beginCombatPointer(event)
      if (!this.active() || !onCanvas) return

      // Keep the existing convention: every touch beginning in the left 48% controls movement.
      if (leftZone && this.joystickPointerId === null) {
        this.joystickPointerId = event.pointerId
        this.origin = { x: event.clientX, y: event.clientY }
        this.stick.style.left = `${event.clientX}px`
        this.stick.style.top = `${event.clientY}px`
        this.stick.classList.add('is-active')
        try { this.canvas.setPointerCapture(event.pointerId) } catch { /* Some browser shells do not expose capture. */ }
      }
    }, { capture: true, passive: false })

    this.listen(window, 'pointermove', event => {
      if (event.pointerType !== 'touch') return
      if (event.pointerId === this.joystickPointerId) {
        let dx = event.clientX - this.origin.x
        let dy = event.clientY - this.origin.y
        const length = Math.hypot(dx, dy)
        if (length > JOYSTICK_RADIUS) {
          dx = (dx / length) * JOYSTICK_RADIUS
          dy = (dy / length) * JOYSTICK_RADIUS
        }
        this.knob.style.transform = `translate(${dx}px, ${dy}px)`
        this.input.setTouchMove(dx / JOYSTICK_RADIUS, -dy / JOYSTICK_RADIUS)
      } else {
        this.recognizer.pointerMove(event.pointerId, event.clientX, event.clientY)
        this.updateCombatPointer(event)
      }
    }, { capture: true, passive: false })

    this.listen(window, 'pointerup', event => this.finishPointer(event, false), { capture: true })
    this.listen(window, 'pointercancel', event => this.finishPointer(event, true), { capture: true })
    this.listen(window, 'lostpointercapture', event => this.finishPointer(event, true), { capture: true })
    this.listen(window, 'keydown', event => {
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        this.guardKeys.add(event.code)
        this.syncGuarding()
      }
    })
    this.listen(window, 'keyup', event => {
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        this.guardKeys.delete(event.code)
        this.syncGuarding()
      }
    })
    this.listen(window, 'blur', () => {
      this.guardKeys.clear()
      this.resetCombatPointer()
    })
  }

  dispose(): void {
    for (const off of this.listeners) off()
    this.listeners.length = 0
    this.recognizer.cancelAll()
    this.guardKeys.clear()
    this.resetJoystick()
    this.resetCombatPointer()
  }

  private listen<K extends keyof WindowEventMap>(target: Window, type: K, fn: (event: WindowEventMap[K]) => void, options?: AddEventListenerOptions): void {
    const listener = fn as EventListener
    target.addEventListener(type, listener, options)
    this.listeners.push(() => target.removeEventListener(type, listener, options))
  }

  private finishPointer(event: PointerEvent, cancelled: boolean): void {
    if (event.pointerType !== 'touch') return
    if (event.pointerId === this.joystickPointerId) this.resetJoystick()
    const wasCombatPointer = event.pointerId === this.combatPointerId
    const suppressGesture = wasCombatPointer && this.guardTriggered
    if (wasCombatPointer) this.resetCombatPointer()

    if (cancelled) {
      this.recognizer.pointerCancel(event.pointerId)
      return
    }

    const gesture = this.recognizer.pointerUp(event.pointerId, event.clientX, event.clientY, event.timeStamp)
    if (!suppressGesture && gesture && this.active()) this.dispatchGesture(gesture)
  }

  private beginCombatPointer(event: PointerEvent): void {
    this.combatPointerId = event.pointerId
    this.combatOrigin = { x: event.clientX, y: event.clientY }
    this.guardTriggered = false
    this.guardTimer = window.setTimeout(() => {
      this.guardTimer = null
      if (this.combatPointerId !== event.pointerId || !this.active()) return
      this.guardTriggered = true
      this.syncGuarding()
    }, GUARD_HOLD_MS)
  }

  private updateCombatPointer(event: PointerEvent): void {
    if (event.pointerId !== this.combatPointerId) return
    const distance = Math.hypot(event.clientX - this.combatOrigin.x, event.clientY - this.combatOrigin.y)
    if (distance <= GUARD_DRIFT_CANCEL_PX) return
    if (this.guardTimer !== null) {
      window.clearTimeout(this.guardTimer)
      this.guardTimer = null
    }
    if (this.guardTriggered) {
      this.guardTriggered = false
      this.syncGuarding()
    }
  }

  private syncGuarding(): void {
    const guarding = this.active() && (this.guardTriggered || this.guardKeys.size > 0)
    if (this.guardActive === guarding) return
    this.guardActive = guarding
    this.onGuard(guarding)
  }

  private resetCombatPointer(): void {
    if (this.guardTimer !== null) window.clearTimeout(this.guardTimer)
    this.guardTimer = null
    this.combatPointerId = null
    this.guardTriggered = false
    this.syncGuarding()
  }

  private dispatchGesture(gesture: RecognizedTouchGesture): void {
    window.dispatchEvent(new CustomEvent<RecognizedTouchGesture>(TOUCH_GESTURE_EVENT, { detail: gesture }))
  }

  private isInteractive(event: PointerEvent): boolean {
    return event.composedPath().some(target => target instanceof Element && target.matches(EXCLUDED_TARGETS))
  }

  private resetJoystick(): void {
    this.joystickPointerId = null
    this.knob.style.transform = ''
    this.stick.classList.remove('is-active')
    this.input.setTouchMove(0, 0)
  }
}
