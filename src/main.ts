import './styles/main.css'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { Renderer } from './engine/renderer'
import { Game } from './game/game'
import {
  COMBAT_ACTION_EVENT,
  INCOMING_ATTACK_WINDOW_EVENT,
  TouchCombatRouter,
  type CombatActionCommand,
  type IncomingAttackWindow,
} from './game/combat-input'
import { TOUCH_GESTURE_EVENT, TouchControls } from './ui/touch'
import type { RecognizedTouchGesture } from './ui/gesture-recognizer'
import { Ui } from './ui/ui'

function boot(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const uiRoot = document.getElementById('ui')!
  const input = new Input(canvas)
  const renderer = new Renderer(canvas, 'medium')
  const game = new Game(renderer, input)
  let loop: GameLoop
  let ui: Ui
  let shownInvestigationNoteId = 0

  const syncInvestigationNote = () => {
    const note = game.currentInvestigationNote
    if (!note) {
      if (shownInvestigationNoteId !== 0) {
        ui.hideInvestigationNote()
        shownInvestigationNoteId = 0
      }
      return
    }
    if (note.id === shownInvestigationNoteId) return
    shownInvestigationNoteId = note.id
    ui.showInvestigationNote(note.text, game.getKnightPortraitPixels())
  }

  const pause = () => {
    if (game.mode !== 'playing') return
    if (game.pause()) ui.show('pause')
    else ui.updateHud(game.state, {
      canPause: game.canPause && !game.isPraying,
      canPray: game.canPrayNow,
      isPraying: game.isPraying,
      interactionPrompt: game.interactionPrompt,
      statusMessage: game.currentStatusMessage,
      priestHealthPercent: game.priestHealthPercent,
    })
  }
  const resume = () => {
    if (game.mode !== 'paused') return
    game.resume()
    ui.show('hud')
    loop.resetAccumulator()
  }

  ui = new Ui(uiRoot, {
    start: () => {
      game.start()
      ui.show('hud')
      loop.resetAccumulator()
    },
    pause,
    resume,
    quit: () => {
      game.toTitle()
      ui.show('title')
    },
    interact: () => game.interact(),
    pray: () => game.pray(),
  })

  new TouchControls(uiRoot, input, () => game.mode === 'playing', guarding => game.setGuarding(guarding))
  const combatInput = new TouchCombatRouter()
  game.setAttackWindowSink(attackWindow => {
    window.dispatchEvent(new CustomEvent<IncomingAttackWindow | null>(INCOMING_ATTACK_WINDOW_EVENT, { detail: attackWindow }))
  })
  window.addEventListener(TOUCH_GESTURE_EVENT, event => {
    const gesture = (event as CustomEvent<RecognizedTouchGesture>).detail
    const action = combatInput.route(gesture)
    if (action) window.dispatchEvent(new CustomEvent<CombatActionCommand>(COMBAT_ACTION_EVENT, { detail: action }))
  })
  // Desktop playtests use a left click in place of the mobile tap gesture.
  canvas.addEventListener('pointerup', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.target !== canvas || game.mode !== 'playing') return
    const action = combatInput.route({
      kind: 'tap',
      pointerId: event.pointerId,
      startedAt: event.timeStamp,
      endedAt: event.timeStamp,
      startX: event.clientX,
      startY: event.clientY,
      endX: event.clientX,
      endY: event.clientY,
      deltaX: 0,
      deltaY: 0,
      distance: 0,
      durationMs: 0,
    })
    if (action) window.dispatchEvent(new CustomEvent<CombatActionCommand>(COMBAT_ACTION_EVENT, { detail: action }))
  })
  window.addEventListener(COMBAT_ACTION_EVENT, event => {
    game.handleCombatAction((event as CustomEvent<CombatActionCommand>).detail)
  })
  // Enemy patterns publish active/parry intervals using performance.now(), shared with Pointer events.
  window.addEventListener(INCOMING_ATTACK_WINDOW_EVENT, event => {
    combatInput.setIncomingAttackWindow((event as CustomEvent<IncomingAttackWindow | null>).detail)
  })

  loop = new GameLoop({
    beforeFrame: frameSeconds => input.update(frameSeconds),
    step: dt => {
      if (input.consume('pause')) {
        if (game.mode === 'playing') pause()
        else if (game.mode === 'paused') resume()
      }
      if (game.mode === 'playing' || game.mode === 'ending') game.step(dt)
    },
    render: (_alpha, frameSeconds) => {
      game.render(frameSeconds)
      ui.setImpurityPresentation(game.state.impurity)
      syncInvestigationNote()
      if (game.mode === 'wake') {
        if (ui.screen !== 'wake') ui.show('wake')
      } else if (game.mode === 'ending') {
        if (ui.screen !== 'ending') ui.show('ending')
        ui.setEndingPresentation(game.priestEndingBlackout, game.priestEndingMessage)
      } else if (game.mode === 'playing' || game.mode === 'paused') {
        ui.updateHud(game.state, {
          canPause: game.canPause && !game.isPraying,
          canPray: game.canPrayNow,
          isPraying: game.isPraying,
          interactionPrompt: game.interactionPrompt,
          statusMessage: game.currentStatusMessage,
          priestHealthPercent: game.priestHealthPercent,
        })
      }
      loop.paused = game.mode !== 'playing' && game.mode !== 'ending'
    },
  })
  loop.start()

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('game:pause', pause)
  ;(window as unknown as { __game: unknown }).__game = { game, ui, input, combatInput }
}

try {
  boot()
} catch (error) {
  console.error(error)
  const root = document.getElementById('ui')
  if (root) root.innerHTML = `<div class="fatal">Le jeu n’a pas pu démarrer : ${String((error as Error)?.message ?? error).replace(/[<>&]/g, '')}</div>`
}
