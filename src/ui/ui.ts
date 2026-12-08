import type { BetaState, ZoneId } from '../game/rules'
import { BETA_TUNING } from '../game/beta-tuning'

export type UiScreen = 'title' | 'hud' | 'pause' | 'ending' | 'wake'
export type HudSnapshot = {
  canPause: boolean
  canPray: boolean
  isPraying: boolean
  interactionPrompt: string | null
  statusMessage: string
  priestHealthPercent: number | null
}
export type UiActions = {
  start(): void
  pause(): void
  resume(): void
  quit(): void
  interact(): void
  pray(): void
}

export function formatBossHealthPercent(percent: number): string {
  return `${percent.toFixed(1)} %`
}

const ZONE_LABELS: Record<ZoneId, string> = {
  village: 'Village — place centrale',
  woods: 'Bois sombres',
  church: 'Vieille église',
  catacombs: 'Catacombes',
}
const OBJECTIVES: Record<ZoneId, string> = {
  village: 'Explorer le village désert',
  woods: 'Suivre les traces de sang',
  church: 'Chercher le passage sous l’église',
  catacombs: 'Trouver la source de l’infection',
}

/** French-only UI for the playable first-part blockout. */
export class Ui {
  screen: UiScreen = 'title'

  constructor(private readonly root: HTMLElement, private readonly actions: UiActions) {
    this.root.innerHTML = this.template()
    this.root.addEventListener('click', event => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-action]')
      if (!button || button.disabled) return
      switch (button.dataset.action) {
        case 'start': this.actions.start(); break
        case 'pause': this.actions.pause(); break
        case 'resume': this.actions.resume(); break
        case 'quit': this.actions.quit(); break
        case 'interact': this.actions.interact(); break
        case 'pray': this.actions.pray(); break
      }
    })
    this.show('title')
  }

  show(screen: UiScreen): void {
    this.screen = screen
    this.root.dataset.activeScreen = screen
    for (const panel of this.root.querySelectorAll<HTMLElement>('[data-screen]')) {
      const name = panel.dataset.screen
      const active = name === screen || (name === 'hud' && screen === 'pause')
      panel.classList.toggle('is-active', active)
      panel.setAttribute('aria-hidden', String(!active))
    }
  }

  showInvestigationNote(text: string, portraitPixels: Uint8ClampedArray | null): void {
    const panel = this.root.querySelector<HTMLElement>('.investigation-note')!
    const hud = this.root.querySelector<HTMLElement>('.screen-hud')!
    this.root.querySelector<HTMLElement>('.investigation-note-text')!.textContent = text
    panel.hidden = false
    hud.dataset.noteActive = 'true'
    if (!portraitPixels) return
    const canvas = this.root.querySelector<HTMLCanvasElement>('.knight-portrait')!
    const context = canvas.getContext('2d')
    if (context && portraitPixels.length === canvas.width * canvas.height * 4) {
      const image = context.createImageData(canvas.width, canvas.height)
      image.data.set(portraitPixels)
      context.putImageData(image, 0, 0)
    }
  }

  hideInvestigationNote(): void {
    this.root.querySelector<HTMLElement>('.investigation-note')!.hidden = true
    delete this.root.querySelector<HTMLElement>('.screen-hud')!.dataset.noteActive
  }

  updateHud(state: BetaState, snapshot: HudSnapshot): void {
    const fill = this.root.querySelector<HTMLElement>('.health-fill')!
    const percent = Math.max(0, Math.min(100, (state.health / state.maxHealth) * 100))
    updateLaggingBar(fill, this.root.querySelector<HTMLElement>('.health-ghost')!, percent)
    fill.setAttribute('aria-valuenow', String(Math.round(percent)))
    fill.setAttribute('aria-valuetext', `${Math.round(percent)} %`)
    this.root.querySelector<HTMLElement>('.zone-name')!.textContent = ZONE_LABELS[state.zone]
    this.root.querySelector<HTMLElement>('.objective-title')!.textContent = state.phase === 'priest' ? 'Résister au prêtre' : OBJECTIVES[state.zone]

    const pause = this.root.querySelector<HTMLButtonElement>('[data-action="pause"]')!
    pause.disabled = !snapshot.canPause
    pause.title = snapshot.canPause ? 'Mettre en pause' : 'La pause sera disponible après le combat.'

    const pray = this.root.querySelector<HTMLButtonElement>('[data-action="pray"]')!
    pray.hidden = false
    pray.disabled = !snapshot.canPray || snapshot.isPraying
    pray.title = snapshot.canPray ? 'Prier et réduire l’impureté' : 'Disponible cinq secondes après le combat proche.'
    pray.textContent = snapshot.isPraying ? 'En prière…' : 'Prier'

    const interact = this.root.querySelector<HTMLButtonElement>('[data-action="interact"]')!
    interact.hidden = !snapshot.interactionPrompt
    interact.textContent = snapshot.interactionPrompt ?? 'Continuer'

    const message = this.root.querySelector<HTMLElement>('.status-message')!
    message.textContent = snapshot.statusMessage
    message.hidden = !snapshot.statusMessage

    const boss = this.root.querySelector<HTMLElement>('.boss-health-panel')!
    boss.hidden = snapshot.priestHealthPercent === null
    this.root.querySelector<HTMLElement>('.screen-hud')!.dataset.bossActive = String(snapshot.priestHealthPercent !== null)
    if (snapshot.priestHealthPercent !== null) {
      const bossPercent = Math.max(0, Math.min(100, snapshot.priestHealthPercent))
      const bossFill = this.root.querySelector<HTMLElement>('.boss-health-fill')!
      updateLaggingBar(bossFill, this.root.querySelector<HTMLElement>('.boss-health-ghost')!, bossPercent)
      bossFill.setAttribute('aria-valuenow', bossPercent.toFixed(1))
      bossFill.setAttribute('aria-valuetext', formatBossHealthPercent(bossPercent))
    }

    const observation = this.root.querySelector<HTMLElement>('.observation')!
    observation.textContent = state.impurity >= BETA_TUNING.impurity.highThreshold
      ? 'L’impureté pèse sur les gestes du chevalier.'
      : state.phase === 'priest'
        ? 'L’odeur du prêtre écrase les sens.'
        : 'Une odeur d’impureté vous saisit.'
  }

  setImpurityPresentation(level: number): void {
    const normalized = Math.max(0, Math.min(1, level))
    const opacity = normalized < 0.45 ? 0 : Math.min(0.68, (normalized - 0.45) * 1.2)
    this.root.style.setProperty('--impurity-opacity', opacity.toFixed(2))
    this.root.classList.toggle('impurity-critical', normalized >= BETA_TUNING.impurity.highThreshold)
  }

  setEndingPresentation(blackout: number, message: string): void {
    this.root.style.setProperty('--ending-blackout', String(Math.max(0, Math.min(1, blackout))))
    const line = this.root.querySelector<HTMLElement>('.ending-line')!
    line.textContent = message
    line.hidden = message.length === 0
  }

  private template(): string {
    return /* html */ `
      <section class="screen screen-title" data-screen="title">
        <div class="title-panel">
          <p class="eyebrow">L’enquête commence</p>
          <h1>Cendreval</h1>
          <p class="title-subtitle">Les Cendres du Serment</p>
          <p class="title-copy">Le village est désert. Les traces de sang s’éloignent de la place.</p>
          <button class="primary-button" data-action="start">Commencer l’enquête</button>
          <p class="control-hint">Déplacement : joystick à gauche ou touches WASD. À droite, tap : attaque ou parade au bon timing; swipe : esquive; maintien : garde. À la souris, clic : attaque ou parade; Shift : garde. Approchez-vous des traces et utilisez le bouton d’interaction pour changer de zone.</p>
        </div>
      </section>

      <section class="screen screen-hud" data-screen="hud" aria-hidden="true">
        <div class="hud-top">
          <div class="player-vitals">
            <div class="zone-name">Village — place centrale</div>
            <div class="health-panel" aria-label="Vitalité du chevalier">
              <span class="health-label">Vie</span>
              <div class="health-track">
                <i class="health-ghost" aria-hidden="true"></i>
                <i class="health-fill" role="progressbar" aria-label="Vie du chevalier" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"></i>
                <span class="health-segments" aria-hidden="true"></span>
              </div>
            </div>
          </div>
          <div class="hud-top-actions">
            <button class="context-button prayer-button" data-action="pray" disabled>Prier</button>
            <button class="pause-button" data-action="pause" aria-label="Mettre en pause">Pause</button>
          </div>
        </div>
        <div class="boss-health-panel" hidden aria-label="Barre de vie du prêtre">
          <span class="boss-health-name">Le prêtre</span>
          <div class="health-track">
            <i class="boss-health-ghost health-ghost" aria-hidden="true"></i>
            <i class="boss-health-fill" role="progressbar" aria-label="Vie du prêtre" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"></i>
            <span class="health-segments" aria-hidden="true"></span>
          </div>
        </div>
        <aside class="investigation-note" hidden aria-live="polite" aria-atomic="true">
          <canvas class="knight-portrait" width="128" height="128" role="img" aria-label="Portrait du chevalier sous son heaume fermé"></canvas>
          <div class="investigation-note-content">
            <span class="investigation-note-title">Notes d’enquête</span>
            <p class="investigation-note-text"></p>
          </div>
        </aside>
        <div class="objective-panel">
          <span class="eyebrow">Enquête</span>
          <strong class="objective-title">Explorer le village désert</strong>
          <span class="observation">Une odeur d’impureté vous saisit.</span>
        </div>
        <p class="status-message" aria-live="polite" hidden></p>
        <div class="hud-actions">
          <button class="context-button" data-action="interact" hidden>Suivre les traces</button>
        </div>
        <div class="touch" aria-hidden="true">
          <div class="touch-stick"><i></i></div>
        </div>
      </section>

      <section class="screen screen-pause" data-screen="pause" aria-hidden="true">
        <div class="pause-panel">
          <p class="eyebrow">Enquête en pause</p>
          <h2>Pause</h2>
          <p>Les combats proches doivent être terminés depuis cinq secondes avant de mettre le jeu en pause.</p>
          <button class="primary-button" data-action="resume">Reprendre</button>
          <button class="secondary-button" data-action="quit">Retour au titre</button>
        </div>
      </section>

      <section class="screen screen-wake" data-screen="wake" aria-hidden="true">
        <div class="wake-panel">
          <p class="eyebrow">Fin de la bêta</p>
          <h2>Dix ans plus tard</h2>
          <p>Le chevalier ouvre les yeux. La bêta s’arrête ici.</p>
        </div>
      </section>

      <section class="screen screen-ending" data-screen="ending" aria-hidden="true">
        <p class="ending-line" aria-live="polite"></p>
      </section>

      <section class="orientation-warning" aria-live="polite">
        <div><span class="eyebrow">Cendreval</span><h2>Tournez votre appareil</h2><p>Cette bêta se joue en paysage.</p></div>
      </section>
    `
  }
}

function updateLaggingBar(fill: HTMLElement, ghost: HTMLElement, percent: number): void {
  const previous = Number(fill.dataset.percent ?? 100)
  if (Math.abs(previous - percent) < 0.01) return
  const width = `${percent}%`
  fill.style.width = width
  if (percent < previous) {
    ghost.style.transition = 'width 560ms cubic-bezier(0.18, 0.66, 0.35, 1) 140ms'
  } else {
    // Healing and respawn should read immediately instead of leaving a stale damage trail.
    ghost.style.transition = 'none'
  }
  ghost.style.width = width
  fill.dataset.percent = String(percent)
}
