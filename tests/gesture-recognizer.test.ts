import { describe, expect, it } from 'vitest'
import { TouchGestureRecognizer } from '../src/ui/gesture-recognizer'

function begin(recognizer: TouchGestureRecognizer, id = 1, x = 200, y = 120, time = 100): void {
  recognizer.pointerDown(id, x, y, time, true)
}

describe('touch gesture recognition', () => {
  it('recognizes a short tap with only finger-sized movement', () => {
    const recognizer = new TouchGestureRecognizer()
    begin(recognizer)
    recognizer.pointerMove(1, 204, 123)
    expect(recognizer.pointerUp(1, 204, 123, 250)).toMatchObject({ kind: 'tap', distance: 5, durationMs: 150 })
  })

  it('ignores a pointer that started in an excluded zone', () => {
    const recognizer = new TouchGestureRecognizer()
    recognizer.pointerDown(1, 80, 120, 100, false)
    expect(recognizer.pointerUp(1, 180, 120, 200)).toBeNull()
  })

  it('recognizes directional swipes without assigning a gameplay action', () => {
    const recognizer = new TouchGestureRecognizer()
    begin(recognizer)
    recognizer.pointerMove(1, 275, 120)
    expect(recognizer.pointerUp(1, 275, 120, 340)).toMatchObject({ kind: 'swipe', direction: 'right', deltaX: 75 })
  })

  it('quantizes diagonal direction and cardinal up correctly', () => {
    const diagonal = new TouchGestureRecognizer()
    begin(diagonal)
    expect(diagonal.pointerUp(1, 255, 65, 260)?.direction).toBe('up-right')

    const up = new TouchGestureRecognizer()
    begin(up)
    expect(up.pointerUp(1, 200, 50, 260)?.direction).toBe('up')
  })

  it('rejects movement below the swipe threshold instead of guessing', () => {
    const recognizer = new TouchGestureRecognizer()
    begin(recognizer)
    expect(recognizer.pointerUp(1, 235, 120, 260)).toBeNull()
  })

  it('rejects tiny movement that exceeds the tap duration', () => {
    const recognizer = new TouchGestureRecognizer()
    begin(recognizer)
    expect(recognizer.pointerUp(1, 203, 121, 420)).toBeNull()
  })

  it('does not treat a large out-and-back drift as a tap', () => {
    const recognizer = new TouchGestureRecognizer()
    begin(recognizer)
    recognizer.pointerMove(1, 225, 120)
    expect(recognizer.pointerUp(1, 202, 120, 210)).toBeNull()
  })

  it('rejects swipes that last longer than the upper bound', () => {
    const recognizer = new TouchGestureRecognizer()
    begin(recognizer)
    expect(recognizer.pointerUp(1, 280, 120, 900)).toBeNull()
  })

  it('recognizes separate gestures while two pointers are active', () => {
    const recognizer = new TouchGestureRecognizer()
    begin(recognizer)
    recognizer.pointerMove(1, 260, 120)
    recognizer.pointerDown(2, 300, 200, 150, true)
    expect(recognizer.isMultiTouch).toBe(true)
    expect(recognizer.pointerUp(1, 260, 120, 200)).toMatchObject({ kind: 'swipe', direction: 'right' })
    expect(recognizer.pointerUp(2, 300, 200, 210)).toMatchObject({ kind: 'tap' })
    expect(recognizer.isMultiTouch).toBe(false)

    begin(recognizer, 3)
    expect(recognizer.pointerUp(3, 270, 120, 240)?.kind).toBe('swipe')
  })

  it('cancels interrupted contacts without generating a gesture', () => {
    const recognizer = new TouchGestureRecognizer()
    begin(recognizer)
    recognizer.pointerCancel(1)
    expect(recognizer.pointerUp(1, 260, 120, 200)).toBeNull()
  })
})
