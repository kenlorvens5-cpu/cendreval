import type { Input } from '../engine/input'
import { TouchGestureRecognizer, type RecognizedTouchGesture } from './gesture-recognizer'

export const TOUCH_GESTURE_EVENT = 'cendreval:touch-gesture'
const JOYSTICK_ZONE_RATIO = 0.48
const JOYSTICK_RADIUS = 54
const EXCLUDED_TARGETS = 'button, a, input, textarea, select, [role="button"], [data-no-gesture]'

/** Left-side joystick plus neutral right-side gesture recognition for the beta. */
export class TouchControls {
  private joystickPointerId: number | null = null
  private origin = { x: 0, y: 0 }
  private readonly stick: HTMLElement
  private readonly knob: HTMLElement
  private readonly canvas: HTMLCanvasElement
  private readonly recognizer = new TouchGestureRecognizer()
  private readonly listeners: Array<() => void> = []

  constructor(root: HTMLElement, private readonly input: Input, private readonly active: () => boolean) {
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
      const eligibleGesture = this.active() && onCanvas && !leftZone && !this.isInteractive(event)
      this.recognizer.pointerDown(event.pointerId, event.clientX, event.clientY, event.timeStamp, eligibleGesture)

      if (this.recognizer.isMultiTouch) {
        this.resetJoystick()
        event.preventDefault()
        return
      }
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
      if (this.recognizer.isMultiTouch) return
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
      }
    }, { capture: true, passive: false })

    this.listen(window, 'pointerup', event => this.finishPointer(event, false), { capture: true })
    this.listen(window, 'pointercancel', event => this.finishPointer(event, true), { capture: true })
    this.listen(window, 'lostpointercapture', event => this.finishPointer(event, true), { capture: true })
  }

  dispose(): void {
    for (const off of this.listeners) off()
    this.listeners.length = 0
    this.recognizer.cancelAll()
    this.resetJoystick()
  }

  private listen<K extends keyof WindowEventMap>(target: Window, type: K, fn: (event: WindowEventMap[K]) => void, options?: AddEventListenerOptions): void {
    const listener = fn as EventListener
    target.addEventListener(type, listener, options)
    this.listeners.push(() => target.removeEventListener(type, listener, options))
  }

  private finishPointer(event: PointerEvent, cancelled: boolean): void {
    if (event.pointerType !== 'touch') return
    if (event.pointerId === this.joystickPointerId) this.resetJoystick()

    if (cancelled) {
      this.recognizer.pointerCancel(event.pointerId)
      return
    }

    const gesture = this.recognizer.pointerUp(event.pointerId, event.clientX, event.clientY, event.timeStamp)
    if (gesture && this.active()) this.dispatchGesture(gesture)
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
