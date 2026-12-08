import * as THREE from 'three'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import { FollowCamera } from './camera'
import {
  advanceEnemyCombat,
  beginEnemyTelegraph,
  createEnemyCombatState,
  hasUnansweredAttackExpired,
  resolveCombatCommand,
  type EnemyCombatState,
} from './combat-core'
import type { CombatActionCommand, IncomingAttackWindow } from './combat-input'
import { BETA_TUNING } from './beta-tuning'
import { advanceSwordCombo, createSwordComboState, type SwordComboState } from './sword-combo'
import {
  advanceTime,
  areAllEnemiesDefeated,
  beginPriestFight,
  breakPot,
  canPray,
  changeImpurity,
  createBetaState,
  defeatEnemy,
  endBetaAtWake,
  recordKnightHit,
  respawn,
  takeDamage,
  enterZone,
  type BetaState,
  type ZoneId,
} from './rules'
import { ZONE_IDS, getZonePassage } from './zone-catalog'
import { buildZoneBlockout, type PlaceholderEnemySpawn, type ZoneBlockout } from './zone-blockout'
import { getSurfaceMaps } from './surface-textures'
import { Effects } from './fx'
import { buildEnemyVisual, buildPriestVisual, type EnemyVisualAnimator, type PriestVisualAnimator } from './enemy-models'
import type { GestureDirection } from '../ui/gesture-recognizer'

export type Mode = 'title' | 'playing' | 'paused' | 'ending' | 'wake'
const SWORD_SWING_SECONDS = 0.24
type AttackWindowSink = (window: IncomingAttackWindow | null) => void

type EnemyRuntime = {
  id: string
  zone: ZoneId
  kind: PlaceholderEnemySpawn['kind']
  wave: number
  root: THREE.Group
  state: EnemyCombatState
  attackOrigin: THREE.Vector3 | null
  attackDirection: THREE.Vector3 | null
  animate: EnemyVisualAnimator
  behaviorPhase: number
}

type PotRuntime = { id: string; zone: ZoneId; root: THREE.Group }
type DodgeState = { direction: THREE.Vector3; remaining: number }
type ZoneAtmosphere = {
  background: string
  fog: string
  fogNear: number
  fogFar: number
  hemisphereSky: string
  hemisphereGround: string
  hemisphereIntensity: number
  keyColor: string
  keyIntensity: number
}

const ZONE_ATMOSPHERES: Record<ZoneId, ZoneAtmosphere> = {
  village: {
    background: '#1b1a18', fog: '#302d29', fogNear: 34, fogFar: 82,
    hemisphereSky: '#d8d1c6', hemisphereGround: '#655b4e', hemisphereIntensity: 2.2,
    keyColor: '#e8dac5', keyIntensity: 2.1,
  },
  woods: {
    background: '#0d1211', fog: '#151a19', fogNear: 12, fogFar: 48,
    hemisphereSky: '#9eabb0', hemisphereGround: '#292a25', hemisphereIntensity: 1.3,
    keyColor: '#c0c8cb', keyIntensity: 1.32,
  },
  church: {
    background: '#151413', fog: '#1d1b18', fogNear: 18, fogFar: 58,
    hemisphereSky: '#bdb6aa', hemisphereGround: '#36312b', hemisphereIntensity: 1.42,
    keyColor: '#d7cdbd', keyIntensity: 1.5,
  },
  catacombs: {
    background: '#09090b', fog: '#100f12', fogNear: 6, fogFar: 34,
    hemisphereSky: '#8d99a9', hemisphereGround: '#211f20', hemisphereIntensity: 1.0,
    keyColor: '#adb5c3', keyIntensity: 1.15,
  },
}

/**
 * Playable beta blockout. The scene meshes and all numerical values remain replaceable; this
 * runtime owns exploration, entity persistence, combat resolution and the end-of-beta outcome.
 */
export class Game {
  mode: Mode = 'title'
  state: BetaState = createBetaState()
  readonly scene = new THREE.Scene()
  readonly cameraFollow = new FollowCamera()
  readonly camera = this.cameraFollow.camera
  readonly player = new THREE.Group()

  private readonly zones = new Map<ZoneId, ZoneBlockout>()
  private readonly enemies: EnemyRuntime[] = []
  private readonly pots: PotRuntime[] = []
  private readonly priest = new THREE.Group()
  private animatePriest: PriestVisualAnimator = () => undefined
  private readonly effects = new Effects()
  private readonly hemisphere: THREE.HemisphereLight
  private readonly keyLight: THREE.DirectionalLight
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private atmosphere = ZONE_ATMOSPHERES.village
  private readonly blockersForActiveZone: () => ZoneBlockout
  private attackWindowSink: AttackWindowSink = () => undefined
  private activeAttackerId: string | null = null
  private combo: SwordComboState = createSwordComboState()
  private readonly counterOpportunities = new Map<string, number>()
  private animateKnight: (timeSeconds: number, moving: boolean, impurity: number, prayerPose: number, guarding: boolean, recoveryPose: number) => void = () => undefined
  private pendingInvestigationNote: string | null = null
  private investigationNote: { id: number; text: string; expiresAt: number } | null = null
  private investigationNoteId = 0
  private priestCombat: EnemyCombatState | null = null
  private priestDefeatCountdown: number | null = null
  private priestKnockdownRemaining = 0
  private priestEndingElapsed = 0
  private priestEndingStart = new THREE.Vector3()
  private priestEndingTarget = new THREE.Vector3()
  private priestBiteTriggered = false
  private playerDodge: DodgeState | null = null
  private dodgeInvulnerableUntil = 0
  private combatSilenceSeconds = Number.POSITIVE_INFINITY
  private lastNearbyEnemyCount = 0
  private respawnAnimation = 0
  private respawnRecoverySeconds = 0
  private prayerAnimationRemaining = 0
  private guarding = false
  private villageWaveIndex = -1
  private hitstopSeconds = 0
  private swordSwingSeconds = 0
  private statusText = ''
  private statusUntil = 0

  /**
   * `random` ne sert qu'aux tirages de gameplay (chance de 1 % contre le prêtre). Les effets visuels
   * gardent leur propre hasard cosmétique, afin que les tests puissent injecter un tirage fixe.
   */
  constructor(
    private readonly renderer: Renderer,
    private readonly input: Input,
    private readonly random: () => number = Math.random,
  ) {
    this.scene.background = new THREE.Color('#211f1c')
    this.scene.fog = new THREE.Fog('#211f1c', 30, 70)
    this.hemisphere = new THREE.HemisphereLight('#c2bbb0', '#292521', 1.25)
    this.scene.add(this.hemisphere)
    this.keyLight = new THREE.DirectionalLight('#d5c9b7', 1.45)
    this.keyLight.position.set(-8, 15, 8)
    this.keyLight.castShadow = true
    this.scene.add(this.keyLight, this.keyLight.target, this.effects.root)
    this.applyZoneAtmosphere('village')

    for (const id of ZONE_IDS) {
      const blockout = buildZoneBlockout(id)
      blockout.group.visible = id === 'village'
      this.scene.add(blockout.group)
      this.zones.set(id, blockout)
      for (const spawn of blockout.enemies) this.addEnemy(id, spawn)
      for (const spawn of blockout.pots) this.addPot(id, spawn.id, spawn.position)
    }
    this.buildTemporaryKnight()
    this.scene.add(this.player)
    this.buildPriestPlaceholder()
    this.zones.get('catacombs')!.group.add(this.priest)
    this.priest.visible = false
    this.player.position.copy(this.zones.get('village')!.entry)
    this.cameraFollow.reset(this.player.position)
    this.blockersForActiveZone = () => this.zones.get(this.state.zone)!
    this.resetRuntime()
  }

  setAttackWindowSink(sink: AttackWindowSink): void {
    this.attackWindowSink = sink
  }

  start(): void {
    this.resetRuntime()
    this.state = createBetaState()
    this.state = { ...this.state, maxHealth: BETA_TUNING.player.maxHealth, health: BETA_TUNING.player.maxHealth }
    this.player.position.copy(this.zones.get('village')!.entry)
    this.player.rotation.set(0, 0, 0)
    this.playerDodge = null
    const priestSpawn = this.zones.get('catacombs')!.priestPosition!
    this.priest.position.copy(priestSpawn)
    this.priest.visible = false
    this.mode = 'playing'
    this.cameraFollow.reset(this.player.position)
    this.input.endFrame()
  }

  get canPause(): boolean {
    return !this.isPraying && this.state.phase === 'exploration' && canPray(this.state, this.combatSilenceSeconds)
  }

  get canPrayNow(): boolean {
    return this.prayerAnimationRemaining > 0 || this.state.phase === 'priest' || canPray(this.state, this.combatSilenceSeconds)
  }

  get isPraying(): boolean {
    return this.prayerAnimationRemaining > 0
  }

  setGuarding(guarding: boolean): void {
    const next = guarding && this.mode === 'playing' && this.state.phase !== 'wake'
    if (this.guarding === next) return
    this.guarding = next
    if (next) this.prayerAnimationRemaining = 0
  }

  get interactionPrompt(): string | null {
    if (this.mode !== 'playing' || this.state.phase !== 'exploration') return null
    const blockout = this.zones.get(this.state.zone)!
    const nearby = blockout.exits.find(exit => this.player.position.distanceTo(exit.position) <= BETA_TUNING.transition.interactDistance)
    if (!nearby || !getZonePassage(this.state.zone, nearby.destination)) return null
    if (!this.canUsePassage(nearby.destination)) {
      return 'Vaincre toutes les bêtes du village et de la place pour ouvrir le passage vers les bois'
    }
    const labels: Record<ZoneId, string> = {
      village: 'le village',
      woods: 'les bois sombres',
      church: 'la vieille église',
      catacombs: 'les catacombes',
    }
    if (this.state.zone === 'village' && nearby.destination === 'woods') return 'Suivre les traces vers les bois'
    if (this.state.zone === 'church' && nearby.destination === 'catacombs') return 'Descendre vers les catacombes'
    if (nearby.destination === 'church') return 'Poursuivre vers la vieille église'
    return `Revenir vers ${labels[nearby.destination]}`
  }

  get currentStatusMessage(): string {
    return performance.now() < this.statusUntil ? this.statusText : ''
  }

  get currentInvestigationNote(): { id: number; text: string } | null {
    if (!this.investigationNote || performance.now() >= this.investigationNote.expiresAt) return null
    return { id: this.investigationNote.id, text: this.investigationNote.text }
  }

  getKnightPortraitPixels(): Uint8ClampedArray | null {
    return this.renderer.captureObjectPortrait(this.player, 128)
  }

  get priestHealthPercent(): number | null {
    return this.state.phase === 'priest' ? Math.max(0, Math.min(100, this.state.priestHealth / this.state.priestMaxHealth * 100)) : null
  }

  get priestEndingBlackout(): number {
    return THREE.MathUtils.clamp((this.priestEndingElapsed - 3.5) / 1.8, 0, 1)
  }

  get priestEndingMessage(): string {
    if (this.priestEndingElapsed < 1.2) return 'Le prêtre s’empare du chevalier.'
    if (this.priestEndingElapsed < 3.5) return 'Le prêtre le mord et le laisse pour mort.'
    if (this.priestEndingElapsed >= 5.3) return 'DIX ANS PLUS TARD…'
    return ''
  }

  pause(): boolean {
    if (this.mode !== 'playing') return false
    if (!this.canPause) {
      this.showStatus('La pause et la prière ordinaire sont accessibles cinq secondes après la fin du combat proche.')
      return false
    }
    this.mode = 'paused'
    this.setGuarding(false)
    return true
  }

  resume(): void {
    if (this.mode === 'paused') {
      this.mode = 'playing'
      this.input.endFrame()
    }
  }

  toTitle(): void {
    this.mode = 'title'
    this.setGuarding(false)
    this.prayerAnimationRemaining = 0
    this.attackWindowSink(null)
    this.pendingInvestigationNote = null
    this.investigationNote = null
    this.cameraFollow.reset(this.player.position)
  }

  interact(): void {
    if (this.mode !== 'playing' || this.state.phase !== 'exploration') return
    this.prayerAnimationRemaining = 0
    const blockout = this.zones.get(this.state.zone)!
    const exit = blockout.exits.find(candidate => this.player.position.distanceTo(candidate.position) <= BETA_TUNING.transition.interactDistance)
    if (!exit || !getZonePassage(this.state.zone, exit.destination)) return
    if (!this.canUsePassage(exit.destination)) {
      this.showStatus('Le passage vers les bois reste fermé tant que toutes les bêtes du village et de la place n’ont pas été vaincues.')
      return
    }
    this.transitionTo(exit.destination)
  }

  pray(): boolean {
    if (this.mode !== 'playing' || this.isPraying || !this.canPrayNow) return false
    this.prayerAnimationRemaining = BETA_TUNING.impurity.prayerAnimationSeconds
    this.showStatus(this.state.phase === 'priest'
      ? 'Le chevalier plante son épée et prie, sans quitter le prêtre des yeux.'
      : 'Le chevalier plante son épée dans le sol et prie.')
    return true
  }

  handleCombatAction(command: CombatActionCommand): void {
    if (this.mode !== 'playing' || this.state.phase === 'wake' || this.priestKnockdownRemaining > 0) return
    if (this.isPraying) this.prayerAnimationRemaining = 0
    if (command.action === 'dodge') this.beginDodge(command.direction, command.at)

    if (this.state.phase === 'priest' && command.action !== 'attack') {
      this.handlePriestCommand(command)
      return
    }

    if (command.action === 'attack') {
      this.beginSwordSwing()
      this.attackNearestTarget(command.at)
      return
    }

    const targetId = command.targetId ?? this.activeAttackerId
    const enemy = targetId ? this.enemies.find(item => item.id === targetId) : undefined
    if (!enemy || enemy.zone !== this.state.zone) return
    this.resolveEnemyDefense(enemy, command)
    this.refreshIncomingAttackWindow()
  }

  step(dt: number): void {
    if (this.mode === 'ending') {
      this.advancePriestEnding(dt)
      this.effects.update(dt)
      return
    }
    if (this.mode !== 'playing') return
    if (this.hitstopSeconds > 0) {
      this.hitstopSeconds = Math.max(0, this.hitstopSeconds - dt)
      this.effects.update(dt)
      return
    }
    const now = performance.now()
    this.swordSwingSeconds = Math.max(0, this.swordSwingSeconds - dt)
    if (this.input.consume('interact')) this.interact()
    if (this.isPraying && Math.hypot(this.input.move.x, this.input.move.y) > 0.1) this.prayerAnimationRemaining = 0
    const knockedDown = this.priestKnockdownRemaining > 0
    if (knockedDown) {
      this.priestKnockdownRemaining = Math.max(0, this.priestKnockdownRemaining - dt)
      const recovery = 1 - this.priestKnockdownRemaining / BETA_TUNING.priest.knockdownSeconds
      this.player.rotation.z = 0.68 * (1 - recovery)
      this.player.position.y = -0.22 * (1 - recovery)
      if (this.priestKnockdownRemaining === 0) {
        this.player.rotation.z = 0
        this.player.position.y = 0
      }
    }
    const beforeMovement = this.player.position.clone()
    if (!this.isPraying && !knockedDown) this.updateMovement(dt, now)
    const moving = this.player.position.distanceToSquared(beforeMovement) > 0.0004
    const recoveryPose = this.respawnRecoverySeconds > 0
      ? THREE.MathUtils.clamp(this.respawnRecoverySeconds / BETA_TUNING.player.respawnAnimationSeconds, 0, 1)
      : 0
    this.animateKnight(now * 0.001, moving, this.state.impurity, this.prayerPose(), this.guarding, recoveryPose)
    if (this.state.zone === 'village' && this.state.phase === 'exploration' && this.villageWaveIndex === -1
      && this.player.position.distanceToSquared(beforeMovement) > 0.0001) {
      this.showVillageWave(0)
    }
    this.advanceEnemyCombat(now, dt)
    if (this.priest.visible) this.animatePriest(now * 0.001, this.priestCombat?.phase)
    this.advanceVillageWaveIfDefeated()
    if (this.state.phase === 'exploration' && this.state.zone === 'catacombs') this.tryBeginPriestFight(now)

    const nearCount = this.countNearbyEnemies()
    if (nearCount > 0) this.combatSilenceSeconds = 0
    else if (this.lastNearbyEnemyCount > 0) {
      this.combatSilenceSeconds = 0
      if (this.pendingInvestigationNote) {
        this.investigationNote = {
          id: ++this.investigationNoteId,
          text: this.pendingInvestigationNote,
          expiresAt: now + 8500,
        }
        this.pendingInvestigationNote = null
      }
    }
    else if (Number.isFinite(this.combatSilenceSeconds)) this.combatSilenceSeconds += dt
    this.lastNearbyEnemyCount = nearCount

    this.state = { ...this.state, nearbyEnemies: this.state.phase === 'priest' ? 1 : nearCount }
    this.state = advanceTime(this.state, dt, BETA_TUNING.player.regenerationPerSecond)
    this.advanceImpurity(dt)
    this.advancePrayer(dt)

    if (this.playerDodge) {
      this.playerDodge.remaining = Math.max(0, this.playerDodge.remaining - dt)
      if (this.playerDodge.remaining === 0) this.playerDodge = null
    }
    if (this.respawnAnimation > 0) {
      this.respawnAnimation = Math.max(0, this.respawnAnimation - dt)
      const pulse = 1 + Math.sin((BETA_TUNING.player.respawnAnimationSeconds - this.respawnAnimation) * Math.PI * 4) * 0.05
      this.player.scale.setScalar(pulse)
      if (this.respawnAnimation === 0) this.player.scale.setScalar(1)
    }
    this.respawnRecoverySeconds = Math.max(0, this.respawnRecoverySeconds - dt)
    if (this.priestDefeatCountdown !== null) {
      this.priestDefeatCountdown -= dt
      if (this.priestDefeatCountdown <= 0) {
        this.priestDefeatCountdown = null
        this.setGuarding(false)
        this.receiveDamage(this.state.health, 'priest')
      }
    }
    this.updateImpurityPresentation()
    this.effects.update(dt)
  }

  render(frameSeconds: number): void {
    const aspect = (this.renderer.canvas.clientWidth || 1) / (this.renderer.canvas.clientHeight || 1)
    this.cameraFollow.update(this.player.position, frameSeconds, false, this.reducedMotion, aspect)
    this.renderer.render(this.scene, this.camera)
  }

  private resetRuntime(): void {
    this.attackWindowSink(null)
    this.activeAttackerId = null
    this.combo = createSwordComboState()
    this.counterOpportunities.clear()
    this.priestCombat = null
    this.priestDefeatCountdown = null
    this.priestKnockdownRemaining = 0
    this.priestEndingElapsed = 0
    this.priestBiteTriggered = false
    this.combatSilenceSeconds = Number.POSITIVE_INFINITY
    this.lastNearbyEnemyCount = 0
    this.respawnAnimation = 0
    this.respawnRecoverySeconds = 0
    this.prayerAnimationRemaining = 0
    this.guarding = false
    this.villageWaveIndex = -1
    this.hitstopSeconds = 0
    this.swordSwingSeconds = 0
    this.pendingInvestigationNote = null
    this.investigationNote = null
    this.effects.clear()
    for (const [id, blockout] of this.zones) blockout.group.visible = id === 'village'
    for (const enemy of this.enemies) {
      enemy.root.visible = enemy.zone !== 'village'
      enemy.state = createEnemyCombatState(enemy.id, BETA_TUNING.enemy.health, performance.now())
    }
    for (const pot of this.pots) pot.root.visible = true
    this.player.scale.setScalar(1)
    this.showStatus('', 0)
  }

  private addEnemy(zone: ZoneId, spawn: PlaceholderEnemySpawn): void {
    const root = new THREE.Group()
    root.name = spawn.id
    root.position.copy(spawn.position)
    const animate = buildEnemyVisual(root, spawn.kind)
    const hash = [...spawn.id].reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 7)
    this.zones.get(zone)!.group.add(root)
    this.enemies.push({
      id: spawn.id,
      zone,
      kind: spawn.kind,
      wave: spawn.wave,
      root,
      state: createEnemyCombatState(spawn.id, BETA_TUNING.enemy.health, performance.now()),
      attackOrigin: null,
      attackDirection: null,
      animate,
      behaviorPhase: (hash % 1000) / 1000 * BETA_TUNING.enemy.behavior.childChargePeriodSeconds,
    })
  }

  private addPot(zone: ZoneId, id: string, position: THREE.Vector3): void {
    const root = new THREE.Group()
    root.name = id
    root.position.copy(position)
    const clay = new THREE.MeshStandardMaterial({ color: '#645245', roughness: 1, ...getSurfaceMaps('clay', 2, 2) })
    const rim = new THREE.MeshStandardMaterial({ color: '#776555', roughness: 1, ...getSurfaceMaps('clay', 2, 1) })
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.68, 7), clay)
    body.position.y = 0.38
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.07, 5, 12), rim)
    lip.rotation.x = Math.PI / 2
    lip.position.y = 0.73
    root.add(body, lip)
    root.traverse(object => { if ((object as THREE.Mesh).isMesh) (object as THREE.Mesh).castShadow = true })
    this.zones.get(zone)!.group.add(root)
    this.pots.push({ id, zone, root })
  }

  /** Knight concept: brown-iron plates, closed cylindrical helm, left half-cloak and blessed flame. */
  private buildTemporaryKnight(): void {
    const steel = new THREE.MeshStandardMaterial({
      color: '#625247', roughness: 0.72, metalness: 0.42, ...getSurfaceMaps('iron', 1.2, 1.2),
    })
    const darkSteel = new THREE.MeshStandardMaterial({ color: '#382e28', roughness: 0.78, metalness: 0.32 })
    const cloth = new THREE.MeshStandardMaterial({ color: '#403128', roughness: 0.96, side: THREE.DoubleSide, ...getSurfaceMaps('cloth', 1.5, 1.5) })
    const leather = new THREE.MeshStandardMaterial({ color: '#34251e', roughness: 0.94, ...getSurfaceMaps('leather', 1, 1) })
    const shadow = new THREE.MeshBasicMaterial({ color: '#080807', transparent: true, opacity: 0.42 })
    const ember = new THREE.MeshStandardMaterial({ color: '#e99b4a', emissive: '#d85a1f', emissiveIntensity: 0.72, roughness: 0.72 })
    const bladeMaterial = new THREE.MeshStandardMaterial({
      color: '#b8b2a9', metalness: 0.72, roughness: 0.36, emissive: '#8c411e', emissiveIntensity: 0.18,
    })
    const addMesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, castShadow = true) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(x, y, z)
      mesh.castShadow = castShadow
      parent.add(mesh)
      return mesh
    }

    const groundShadow = addMesh(new THREE.CircleGeometry(0.52, 18), shadow, this.player, 0, 0.025, 0, false)
    groundShadow.rotation.x = -Math.PI / 2

    // Cloth and leather stay visible between the metal plates so the body does not read as one block.
    const skirt = addMesh(new THREE.CylinderGeometry(0.19, 0.29, 0.56, 8), cloth, this.player, 0, 0.91, 0)
    skirt.scale.z = 0.86
    const belt = addMesh(new THREE.CylinderGeometry(0.225, 0.225, 0.095, 8), leather, this.player, 0, 1.17, 0)
    belt.scale.z = 0.86
    for (const side of [-1, 1]) {
      const tasset = addMesh(new THREE.BoxGeometry(0.19, 0.34, 0.055), cloth, this.player, side * 0.115, 0.78, -0.205)
      tasset.rotation.z = side * -0.08
    }

    const torso = new THREE.Group()
    torso.position.set(0, 1.42, 0)
    this.player.add(torso)
    const cuirass = addMesh(new THREE.CylinderGeometry(0.205, 0.28, 0.48, 8), steel, torso, 0, -0.02, 0)
    cuirass.scale.z = 0.82
    const breastplate = addMesh(new THREE.BoxGeometry(0.36, 0.34, 0.085), darkSteel, torso, 0, 0.015, -0.205)
    breastplate.scale.set(1, 1, 0.9)
    const gorget = addMesh(new THREE.CylinderGeometry(0.18, 0.21, 0.11, 8), darkSteel, torso, 0, 0.255, 0)
    gorget.scale.z = 0.84

    for (const side of [-1, 1]) {
      const shoulder = addMesh(new THREE.SphereGeometry(0.2, 9, 7), steel, torso, side * 0.31, 0.22, 0)
      shoulder.scale.set(1.12, 0.72, 0.92)
      shoulder.rotation.z = side * -0.12
      if (side < 0) {
        const upperArm = addMesh(new THREE.CapsuleGeometry(0.105, 0.24, 3, 6), cloth, torso, side * 0.38, -0.09, 0)
        upperArm.rotation.z = side * -0.1
        const bracer = addMesh(new THREE.CapsuleGeometry(0.11, 0.22, 3, 6), steel, torso, side * 0.43, -0.36, -0.055)
        bracer.rotation.z = side * 0.16
        addMesh(new THREE.SphereGeometry(0.105, 8, 6), darkSteel, torso, side * 0.43, -0.54, -0.07)
      }
    }

    // Short half-cloak hangs from the left shoulder without adding unconfirmed heraldry.
    const mantleShape = new THREE.Shape()
    mantleShape.moveTo(-0.07, 0.2)
    mantleShape.lineTo(0.16, 0.18)
    mantleShape.lineTo(0.28, -0.02)
    mantleShape.lineTo(0.34, -0.68)
    mantleShape.lineTo(0.12, -0.75)
    mantleShape.lineTo(-0.04, -0.48)
    mantleShape.closePath()
    const mantle = addMesh(new THREE.ShapeGeometry(mantleShape), cloth, torso, -0.43, 0.12, 0.13)
    mantle.rotation.set(0.1, 0.4, 0.28)

    // Cylindrical faceplate seals the helm; there is no eye slit or visible face.
    addMesh(new THREE.CylinderGeometry(0.105, 0.12, 0.15, 8), darkSteel, torso, 0, 0.35, 0)
    const helmet = new THREE.Group()
    helmet.position.set(0, 0.59, 0)
    torso.add(helmet)
    addMesh(new THREE.CylinderGeometry(0.122, 0.128, 0.25, 14), steel, helmet, 0, 0, 0)
    const helmDome = addMesh(new THREE.SphereGeometry(0.122, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.48), steel, helmet, 0, 0.12, 0)
    helmDome.scale.y = 0.72
    addMesh(new THREE.BoxGeometry(0.025, 0.23, 0.025), darkSteel, helmet, 0, -0.005, -0.127)

    const breathingParts = { rightArm: new THREE.Group(), sword: new THREE.Group() }
    breathingParts.rightArm.position.set(0.34, -0.06, -0.005)
    torso.add(breathingParts.rightArm)
    const swordArm = addMesh(new THREE.CapsuleGeometry(0.105, 0.25, 3, 6), cloth, breathingParts.rightArm, 0.035, -0.15, 0)
    swordArm.rotation.z = -0.14
    const swordBracer = addMesh(new THREE.CapsuleGeometry(0.11, 0.23, 3, 6), steel, breathingParts.rightArm, 0.06, -0.4, -0.055)
    swordBracer.rotation.z = 0.14
    addMesh(new THREE.SphereGeometry(0.105, 8, 6), darkSteel, breathingParts.rightArm, 0.07, -0.57, -0.08)

    breathingParts.sword.position.set(0.075, -0.62, -0.12)
    breathingParts.sword.rotation.set(-0.26, 0, -0.22)
    breathingParts.rightArm.add(breathingParts.sword)
    const blade = addMesh(new THREE.BoxGeometry(0.075, 0.84, 0.035), bladeMaterial, breathingParts.sword, 0, 0.45, 0)
    blade.rotation.z = -0.035
    addMesh(new THREE.BoxGeometry(0.31, 0.055, 0.075), darkSteel, breathingParts.sword, 0, 0.015, 0)
    const grip = addMesh(new THREE.CylinderGeometry(0.036, 0.042, 0.22, 6), leather, breathingParts.sword, 0, -0.12, 0)
    grip.rotation.z = -0.12
    addMesh(new THREE.SphereGeometry(0.055, 7, 5), darkSteel, breathingParts.sword, 0, -0.245, 0)
    const flameTip = addMesh(new THREE.OctahedronGeometry(0.115, 0), ember, breathingParts.sword, 0, 0.91, 0)
    const flameLight = new THREE.PointLight('#efaa68', 2.4, 10, 1.7)
    flameLight.position.set(0, 0.88, 0.03)
    breathingParts.sword.add(flameLight)

    const legs: { hip: THREE.Group; knee: THREE.Group; side: number }[] = []
    for (const side of [-1, 1]) {
      const hip = new THREE.Group()
      hip.position.set(side * 0.145, 0.72, 0)
      this.player.add(hip)
      addMesh(new THREE.CapsuleGeometry(0.12, 0.25, 3, 6), cloth, hip, 0, -0.24, 0)
      const knee = new THREE.Group()
      knee.position.set(0, -0.43, -0.035)
      hip.add(knee)
      addMesh(new THREE.CapsuleGeometry(0.125, 0.27, 3, 6), steel, knee, 0, -0.16, 0)
      const boot = addMesh(new THREE.BoxGeometry(0.2, 0.13, 0.3), leather, knee, 0, -0.32, -0.055)
      boot.rotation.x = -0.08
      legs.push({ hip, knee, side })
    }

    this.animateKnight = (timeSeconds, moving, impurity, prayerPose, guarding, recoveryPose) => {
      const breath = Math.sin(timeSeconds * 2.1)
      const weight = THREE.MathUtils.clamp(impurity, 0, 1)
      const swingProgress = this.swordSwingSeconds > 0 ? 1 - this.swordSwingSeconds / SWORD_SWING_SECONDS : 0
      const swing = Math.sin(Math.PI * THREE.MathUtils.clamp(swingProgress, 0, 1))
      const gait = moving ? Math.sin(timeSeconds * 10.5) : 0
      torso.position.y = 1.42 - weight * 0.06 - prayerPose * 0.24 - recoveryPose * 0.27 + breath * 0.009 + gait * 0.012
      torso.rotation.x = (moving ? -0.055 : 0) + (guarding ? 0.035 : 0) + weight * 0.18 + prayerPose * 0.28 + recoveryPose * 0.32 + swing * 0.045
      helmet.rotation.x = weight * 0.15 + prayerPose * 0.12 + recoveryPose * 0.14
      mantle.rotation.x = 0.1 + weight * 0.035 + gait * 0.018
      breathingParts.rightArm.rotation.x = Math.sin(timeSeconds * 2.1 + 0.6) * 0.025 - (guarding ? 0.38 : 0) + prayerPose * 0.88 - recoveryPose * 0.22 + swing * 0.12
      breathingParts.rightArm.rotation.y = swing * 0.58
      breathingParts.rightArm.rotation.z = -0.14 - swing * 0.16
      breathingParts.sword.position.set(0.075 - prayerPose * 0.13, -0.62 + prayerPose * 0.13 + (guarding ? 0.18 : 0), -0.12 - prayerPose * 0.12)
      breathingParts.sword.rotation.set(-0.26 - prayerPose * 0.95 - swing * 0.16, swing * 0.46, -0.22 - (guarding ? 0.72 : 0) + prayerPose * 3.36 + Math.sin(timeSeconds * 2.1 + 0.6) * 0.018 * (1 - prayerPose) + swing * 0.76)
      for (const leg of legs) {
        const kneeling = leg.side < 0 ? prayerPose : prayerPose * 0.25
        leg.hip.position.y = 0.72 - kneeling * 0.1
        const stride = moving ? gait * 0.2 * leg.side : 0
        leg.hip.rotation.x = kneeling * 0.7 - recoveryPose * 0.62 + stride
        leg.knee.rotation.x = kneeling * -0.92 + recoveryPose * 0.72 - Math.max(0, stride) * 1.2
      }
      flameLight.intensity = 2.15 + Math.sin(timeSeconds * 13) * 0.12 + Math.cos(timeSeconds * 21) * 0.08
      flameTip.scale.setScalar(1 + Math.sin(timeSeconds * 11) * 0.08)
      bladeMaterial.emissiveIntensity = 0.16 + Math.sin(timeSeconds * 12) * 0.035
    }

    this.player.traverse(object => {
      const mesh = object as THREE.Mesh
      if (mesh.isMesh) mesh.castShadow = true
    })
    groundShadow.castShadow = false
  }

  private buildPriestPlaceholder(): void {
    this.animatePriest = buildPriestVisual(this.priest)
    this.priest.position.copy(this.zones.get('catacombs')!.priestPosition!)
    this.priest.traverse(object => { if ((object as THREE.Mesh).isMesh) (object as THREE.Mesh).castShadow = true })

  }

  private updateMovement(dt: number, now: number): void {
    const dx = this.input.move.x
    const dz = -this.input.move.y
    const length = Math.hypot(dx, dz)
    const scale = length > 1 ? 1 / length : 1
    const impurityPenalty = this.state.impurity * BETA_TUNING.impurity.maxMovePenalty
    const moveSpeed = BETA_TUNING.player.moveSpeed * (1 - impurityPenalty)
    let stepX = dx * scale * moveSpeed * dt
    let stepZ = dz * scale * moveSpeed * dt
    if (this.playerDodge) {
      const dodgeSpeed = BETA_TUNING.player.dodgeDistance / BETA_TUNING.player.dodgeDurationSeconds
      stepX += this.playerDodge.direction.x * dodgeSpeed * dt
      stepZ += this.playerDodge.direction.z * dodgeSpeed * dt
    }
    this.tryMove(stepX, stepZ)
    if (length > 0.02) this.player.rotation.y = Math.atan2(-stepX, -stepZ)
    if (this.state.phase === 'priest' && this.priest.visible) this.priest.lookAt(this.player.position.x, 1, this.player.position.z)
    if (now > this.dodgeInvulnerableUntil && !this.playerDodge) this.playerDodge = null
  }

  private tryMove(dx: number, dz: number): void {
    const blockout = this.blockersForActiveZone()
    const bounds = blockout.bounds
    const radius = BETA_TUNING.player.radius
    const canOccupy = (x: number, z: number) => {
      if (x < bounds.minX + radius || x > bounds.maxX - radius || z < bounds.minZ + radius || z > bounds.maxZ - radius) return false
      return !blockout.blockers.some(rect => x + radius > rect.minX && x - radius < rect.maxX && z + radius > rect.minZ && z - radius < rect.maxZ)
    }
    if (canOccupy(this.player.position.x + dx, this.player.position.z)) this.player.position.x += dx
    if (canOccupy(this.player.position.x, this.player.position.z + dz)) this.player.position.z += dz
  }

  private beginDodge(direction: GestureDirection, at: number): void {
    const unit: Record<GestureDirection, [number, number]> = {
      right: [1, 0], 'up-right': [1, -1], up: [0, -1], 'up-left': [-1, -1],
      left: [-1, 0], 'down-left': [-1, 1], down: [0, 1], 'down-right': [1, 1],
    }
    const [screenX, screenY] = unit[direction]
    this.camera.updateMatrixWorld(true)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).setY(0).normalize()
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).setY(0).normalize()
    const world = right.multiplyScalar(screenX).add(up.multiplyScalar(-screenY)).setY(0)
    if (world.lengthSq() < 0.01) world.set(screenX, 0, -screenY)
    world.normalize()
    this.playerDodge = { direction: world, remaining: BETA_TUNING.player.dodgeDurationSeconds }
    this.dodgeInvulnerableUntil = at + BETA_TUNING.player.dodgeInvulnerabilityMs
    this.effects.afterimage(this.player, world)
    this.effects.puff(new THREE.Vector3(this.player.position.x, 0.045, this.player.position.z), 0.8)
  }

  private beginSwordSwing(): void {
    this.swordSwingSeconds = SWORD_SWING_SECONDS
    this.effects.slash(this.player.position, this.player.rotation.y)
  }

  private advanceEnemyCombat(now: number, dt: number): void {
    for (const enemy of this.enemies) {
      if (!enemy.root.visible) continue
      if (enemy.state.phase === 'defeated') continue
      const inCurrentZone = enemy.zone === this.state.zone
      const previous = enemy.state
      const next = advanceEnemyCombat(previous, now, BETA_TUNING.enemy.combat)
      enemy.state = next
      enemy.root.scale.y = (next.phase === 'telegraphing' ? 0.72 : 1) * (enemy.root.userData.baseModelScale ?? 1)
      enemy.animate(now * 0.001, next.phase)
      if (hasUnansweredAttackExpired(previous, next)) {
        if (inCurrentZone && previous.incomingAttackResult === null) {
          const distance = enemy.root.position.distanceTo(this.player.position)
          if (distance <= BETA_TUNING.enemy.hitDistance) this.receiveDamage(BETA_TUNING.enemy.attackDamage, 'enemy')
        }
      }
      if (!inCurrentZone || this.state.phase !== 'exploration' || enemy.state.phase === 'defeated') continue

      const delta = this.player.position.clone().sub(enemy.root.position)
      const distance = delta.length()
      if (distance <= BETA_TUNING.enemy.aggroDistance && distance > BETA_TUNING.enemy.attackDistance && (enemy.state.phase === 'waiting' || enemy.state.phase === 'recovering')) {
        delta.normalize()
        let moveX = delta.x
        let moveZ = delta.z
        let speed: number = BETA_TUNING.enemy.movementSpeed
        if (enemy.kind === 'beast') {
          const zigzag = Math.sin(now * 0.012 + enemy.behaviorPhase * 5) * BETA_TUNING.enemy.behavior.beastZigzag
          moveX -= delta.z * zigzag
          moveZ += delta.x * zigzag
          speed = BETA_TUNING.enemy.behavior.beastSpeed
        } else if (distance <= BETA_TUNING.enemy.behavior.childFearRadius) {
          const behavior = BETA_TUNING.enemy.behavior
          const cycle = ((now * 0.001 + enemy.behaviorPhase) % behavior.childChargePeriodSeconds + behavior.childChargePeriodSeconds)
            % behavior.childChargePeriodSeconds
          if (cycle < behavior.childChargeDurationSeconds) {
            // The child-creature overcomes its fear in short, readable lunges toward the blessed flame.
            speed = behavior.childChargeSpeed
          } else {
            // Between lunges it skirts the sword's reach while keeping pressure on the knight.
            const side = enemy.behaviorPhase % 2 < 1 ? 1 : -1
            moveX = -delta.x * behavior.childRetreatWeight - delta.z * behavior.childOrbitWeight * side
            moveZ = -delta.z * behavior.childRetreatWeight + delta.x * behavior.childOrbitWeight * side
            speed = behavior.childApproachSpeed
          }
        }
        const movementLength = Math.hypot(moveX, moveZ) || 1
        const old = enemy.root.position.clone()
        enemy.root.position.x += moveX / movementLength * speed * dt
        enemy.root.position.z += moveZ / movementLength * speed * dt
        const area = this.blockersForActiveZone()
        if (area.blockers.some(rect => enemy.root.position.x > rect.minX - 0.3 && enemy.root.position.x < rect.maxX + 0.3 && enemy.root.position.z > rect.minZ - 0.3 && enemy.root.position.z < rect.maxZ + 0.3)) enemy.root.position.copy(old)
        enemy.root.lookAt(this.player.position.x, enemy.root.position.y, this.player.position.z)
      }
    }

    if (this.state.phase === 'exploration') {
      let activeCount = this.enemies.filter(enemy => enemy.zone === this.state.zone && enemy.root.visible
        && (enemy.state.phase === 'telegraphing' || enemy.state.phase === 'attacking')).length
      const waiting = this.enemies.filter(enemy => enemy.zone === this.state.zone && enemy.root.visible
        && enemy.state.phase === 'waiting')
        .sort((a, b) => a.root.position.distanceToSquared(this.player.position) - b.root.position.distanceToSquared(this.player.position))
      for (const enemy of waiting) {
        if (activeCount >= BETA_TUNING.enemy.maxConcurrentAttacks) break
        if (enemy.root.position.distanceTo(this.player.position) > BETA_TUNING.enemy.attackDistance) continue
        enemy.state = beginEnemyTelegraph(enemy.state, now, BETA_TUNING.enemy.combat)
        enemy.root.scale.y = 0.72 * (enemy.root.userData.baseModelScale ?? 1)
        activeCount += 1
      }
    }

    if (this.state.phase === 'priest' && this.priestCombat && this.priestDefeatCountdown === null && this.priestKnockdownRemaining <= 0) {
      this.advancePriestCombat(now)
    } else if (this.state.phase === 'priest' && this.priestCombat && this.priestDefeatCountdown !== null && this.priestKnockdownRemaining <= 0) {
      this.advancePriestCombat(now, true)
    }
    this.refreshIncomingAttackWindow()
  }

  private refreshIncomingAttackWindow(): void {
    const threats: { id: string; state: EnemyCombatState }[] = this.state.phase === 'priest' && this.priestCombat
      ? [{ id: 'priest', state: this.priestCombat }]
      : this.enemies.filter(enemy => enemy.zone === this.state.zone && enemy.root.visible)
        .map(enemy => ({ id: enemy.id, state: enemy.state }))
    const imminent = threats.filter(item => item.state.phase === 'attacking' && item.state.incomingAttackWindow)
      .sort((a, b) => a.state.phaseEndsAt! - b.state.phaseEndsAt! || a.id.localeCompare(b.id))[0]
    this.activeAttackerId = imminent?.id ?? null
    this.attackWindowSink(imminent?.state.incomingAttackWindow
      ? { ...imminent.state.incomingAttackWindow, attackerId: imminent.id }
      : null)
  }

  private advancePriestCombat(now: number, aggressive = false): void {
    if (!this.priestCombat) return
    const tuning = aggressive ? {
      ...BETA_TUNING.priest.combat,
      telegraphMs: Math.max(BETA_TUNING.priest.minimumAggressiveTelegraphMs, BETA_TUNING.priest.combat.telegraphMs * BETA_TUNING.priest.aggressiveTelegraphScale),
      recoveryMs: Math.max(BETA_TUNING.priest.minimumAggressiveRecoveryMs, BETA_TUNING.priest.combat.recoveryMs * BETA_TUNING.priest.aggressiveRecoveryScale),
    } : BETA_TUNING.priest.combat
    const previous = this.priestCombat
    this.priestCombat = advanceEnemyCombat(previous, now, tuning)
    if (hasUnansweredAttackExpired(previous, this.priestCombat)) {
      if (previous.incomingAttackResult === null && this.priest.position.distanceTo(this.player.position) <= BETA_TUNING.priest.attackDistance) {
        this.receiveDamage(aggressive ? BETA_TUNING.priest.aggressiveAttackDamage : BETA_TUNING.priest.baseAttackDamage, 'priest')
      }
    }
    if (this.priestCombat.phase === 'waiting') {
      this.priestCombat = beginEnemyTelegraph(this.priestCombat, now, tuning)
    }
  }

  private attackNearestTarget(at: number): void {
    for (const [id, expiresAt] of this.counterOpportunities) {
      if (at > expiresAt) this.counterOpportunities.delete(id)
    }
    const availableCounter = [...this.counterOpportunities.entries()]
      .filter(([, expiresAt]) => at <= expiresAt)
      .sort((a, b) => a[1] - b[1])[0]
    if (availableCounter) {
      const [targetId] = availableCounter
      this.counterOpportunities.delete(targetId)
      if (targetId === 'priest' && this.state.phase === 'priest') {
        this.handlePriestCommand({ action: 'attack', at, hitKind: 'counter' })
        return
      }
      const counterTarget = this.enemies.find(enemy => enemy.id === targetId && enemy.zone === this.state.zone
        && enemy.root.visible && enemy.state.phase !== 'defeated')
      if (counterTarget && this.player.position.distanceTo(counterTarget.root.position) <= BETA_TUNING.enemy.hitDistance) {
        this.applyEnemyHit(counterTarget, at, 'counter')
        return
      }
    }

    const candidates = this.enemies
      .filter(enemy => enemy.zone === this.state.zone && enemy.root.visible && enemy.state.phase !== 'defeated')
      .map(enemy => ({ kind: 'enemy' as const, entity: enemy, distance: this.player.position.distanceTo(enemy.root.position) }))
    const potCandidates = this.pots
      .filter(pot => pot.zone === this.state.zone && pot.root.visible && !this.state.brokenPotIds.includes(pot.id))
      .map(pot => ({ kind: 'pot' as const, entity: pot, distance: this.player.position.distanceTo(pot.root.position) }))
    if (this.state.phase === 'priest') candidates.push({
      kind: 'enemy',
      entity: {
        id: 'priest',
        zone: 'catacombs',
        kind: 'beast',
        wave: 0,
        root: this.priest,
        state: this.priestCombat!,
        attackOrigin: null,
        attackDirection: null,
        animate: this.animatePriest,
        behaviorPhase: 0,
      },
      distance: this.player.position.distanceTo(this.priest.position),
    })
    const nearestPot = potCandidates.filter(item => item.distance <= BETA_TUNING.pot.breakDistance).sort((a, b) => a.distance - b.distance)[0]
    const nearestEnemy = candidates.filter(item => item.distance <= BETA_TUNING.enemy.hitDistance).sort((a, b) => {
      const urgency = (phase: EnemyCombatState['phase'], endsAt: number | null) => phase === 'attacking'
        ? endsAt ?? Number.POSITIVE_INFINITY
        : phase === 'telegraphing' ? (endsAt ?? at) + BETA_TUNING.enemy.combat.attackMs : Number.POSITIVE_INFINITY
      return urgency(a.entity.state.phase, a.entity.state.phaseEndsAt) - urgency(b.entity.state.phase, b.entity.state.phaseEndsAt)
        || a.distance - b.distance
    })[0]
    if (nearestPot && (!nearestEnemy || nearestPot.distance <= nearestEnemy.distance)) {
      const result = breakPot(this.state, nearestPot.entity.id, BETA_TUNING.pot.healing)
      this.state = result.state
      if (result.broken) {
        nearestPot.entity.root.visible = false
        this.showStatus('Le pot se brise et rend un peu de vie.')
      }
      return
    }
    if (!nearestEnemy) return
    if (nearestEnemy.entity.id === 'priest') {
      const combo = advanceSwordCombo(this.combo, at, BETA_TUNING.player.comboBeatMs, BETA_TUNING.player.comboBeatToleranceMs)
      if (this.handlePriestCommand({ action: 'attack', at, hitKind: combo.hit === 3 ? 'finisher' : 'normal' })) this.combo = combo.state
      return
    }
    const enemy = nearestEnemy.entity
    const combo = advanceSwordCombo(this.combo, at, BETA_TUNING.player.comboBeatMs, BETA_TUNING.player.comboBeatToleranceMs)
    this.applyEnemyHit(enemy, at, combo.hit === 3 ? 'finisher' : 'normal', combo.state)
  }

  private applyEnemyHit(enemy: EnemyRuntime, at: number, hitKind: 'normal' | 'finisher' | 'counter', comboState = this.combo): void {
    const previous = enemy.state
    const result = resolveCombatCommand(previous, { action: 'attack', at, hitKind }, BETA_TUNING.enemy.combat)
    this.resolveExpiredIncomingAttack(enemy.id, previous, result.state, enemy.root.position, BETA_TUNING.enemy.hitDistance, BETA_TUNING.enemy.attackDamage, 'enemy')
    enemy.state = result.state
    if (result.status !== 'resolved') return
    this.triggerImpact(enemy.root.position, hitKind !== 'normal')
    if (hitKind !== 'counter') this.combo = comboState
    if (hitKind === 'counter' || hitKind === 'finisher') {
      const away = enemy.root.position.clone().sub(this.player.position).setY(0)
      if (away.lengthSq() > 0.001) enemy.root.position.add(away.normalize().multiplyScalar(BETA_TUNING.enemy.knockbackDistance))
    }
    if (result.defeatedEnemyId) {
      this.state = defeatEnemy(this.state, result.defeatedEnemyId)
      enemy.root.visible = false
      if (this.activeAttackerId === enemy.id) {
        this.activeAttackerId = null
        this.attackWindowSink(null)
      }
      const villageCleared = enemy.zone === 'village' && enemy.kind === 'beast' && this.areAllVillageBeastsDefeated()
      if (enemy.kind === 'beast') {
        this.pendingInvestigationNote = 'Les bêtes ont les yeux entièrement noirs… Elles fuient la lumière du soleil, mais se jettent sur ma lame.'
      }
      this.showStatus(villageCleared
        ? 'Toutes les bêtes du village et de la place sont vaincues. Le passage vers les bois est ouvert.'
        : 'Le chevalier consigne quelques observations dans son carnet.')
    } else this.showStatus(hitKind === 'counter' ? 'Contre spécial : la bête est repoussée.' : hitKind === 'finisher' ? 'Troisième coup : la bête est repoussée.' : 'L’épée frappe la créature.')
    this.refreshIncomingAttackWindow()
  }

  private resolveEnemyDefense(enemy: EnemyRuntime, command: Exclude<CombatActionCommand, { action: 'attack' }>): void {
    const previous = enemy.state
    const result = resolveCombatCommand(previous, command, BETA_TUNING.enemy.combat)
    this.resolveExpiredIncomingAttack(enemy.id, previous, result.state, enemy.root.position, BETA_TUNING.enemy.hitDistance, BETA_TUNING.enemy.attackDamage, 'enemy')
    enemy.state = result.state
    if (result.status !== 'resolved') return
    if (result.reason === 'parry-succeeded') {
      this.counterOpportunities.set(enemy.id, command.at + BETA_TUNING.enemy.counterOpportunityMs)
      this.effects.sparks(this.player.position.clone().add(new THREE.Vector3(0, 1.02, 0)), enemy.root.position.clone().sub(this.player.position))
      this.triggerImpact(this.player.position, true, '#b17c4c')
      this.showStatus('Parade réussie : touchez à nouveau pour contre-attaquer.')
    }
    else if (result.reason === 'parry-missed') {
      this.showStatus('La parade arrive trop tôt ou trop tard.')
      if (enemy.root.position.distanceTo(this.player.position) <= BETA_TUNING.enemy.hitDistance) this.receiveDamage(BETA_TUNING.enemy.attackDamage, 'enemy')
    } else if (result.reason === 'dodge-perfect') {
      this.counterOpportunities.set(enemy.id, command.at + BETA_TUNING.enemy.counterOpportunityMs)
      this.showStatus('Esquive parfaite : touchez à nouveau pour contre-attaquer.')
    } else if (result.reason === 'dodge-succeeded') this.showStatus('Esquive.')
    this.refreshIncomingAttackWindow()
  }

  private resolveExpiredIncomingAttack(
    id: string,
    previous: EnemyCombatState,
    next: EnemyCombatState,
    position: THREE.Vector3,
    hitDistance: number,
    damage: number,
    source: 'enemy' | 'priest',
  ): void {
    if (!hasUnansweredAttackExpired(previous, next)) return
    if (this.activeAttackerId === id) {
      this.activeAttackerId = null
      this.attackWindowSink(null)
    }
    if (position.distanceTo(this.player.position) <= hitDistance) this.receiveDamage(damage, source)
  }

  private handlePriestCommand(command: CombatActionCommand): boolean {
    if (!this.priestCombat) return false
    if (command.action === 'attack') {
      const previous = this.priestCombat
      const result = resolveCombatCommand(previous, command, BETA_TUNING.priest.combat)
      this.resolveExpiredIncomingAttack('priest', previous, result.state, this.priest.position, BETA_TUNING.priest.attackDistance, BETA_TUNING.priest.baseAttackDamage, 'priest')
      this.priestCombat = result.state
      // Finisher and counter resolve with their own reasons; every resolved attack is a landed hit.
      if (result.status !== 'resolved') return false
      this.triggerImpact(this.priest.position, command.hitKind !== 'normal', '#792323')
      const lucky = recordKnightHit(this.state, this.random())
      if (lucky.luckyHit) {
        this.state = lucky.state
        this.priestDefeatCountdown ??= BETA_TUNING.priest.forcedDefeatDelaySeconds
        this.showStatus('Le prêtre vacille, puis laisse éclater sa véritable agressivité.')
      } else {
        const damage = command.hitKind === 'counter'
          ? BETA_TUNING.priest.counterHitPercent
          : command.hitKind === 'finisher' ? BETA_TUNING.priest.finisherHitPercent : BETA_TUNING.priest.ordinaryHitPercent
        this.state = { ...lucky.state, priestHealth: Math.max(1, lucky.state.priestHealth - damage) }
        this.showStatus(command.hitKind === 'counter' ? 'Le contre spécial atteint le prêtre.' : command.hitKind === 'finisher' ? 'Le troisième coup atteint le prêtre.' : 'Le coup entame à peine la barre de vie du prêtre.')
      }
      if (command.hitKind === 'finisher' || command.hitKind === 'counter') this.knockPriestBack()
      this.refreshIncomingAttackWindow()
      return true
    }
    const previous = this.priestCombat
    const result = resolveCombatCommand(previous, command, BETA_TUNING.priest.combat)
    this.resolveExpiredIncomingAttack('priest', previous, result.state, this.priest.position, BETA_TUNING.priest.attackDistance, BETA_TUNING.priest.baseAttackDamage, 'priest')
    this.priestCombat = result.state
    if (result.status !== 'resolved') return false
    if (result.reason === 'parry-succeeded') {
      this.counterOpportunities.set('priest', command.at + BETA_TUNING.enemy.counterOpportunityMs)
      this.effects.sparks(this.player.position.clone().add(new THREE.Vector3(0, 1.02, 0)), this.priest.position.clone().sub(this.player.position))
      this.triggerImpact(this.player.position, true, '#b17c4c')
      this.showStatus('Parade réussie : touchez à nouveau pour contre-attaquer le prêtre.')
    }
    else if (result.reason === 'parry-missed') {
      this.showStatus('Le prêtre projette le chevalier et attend qu’il se relève.')
      this.knockPlayerBack()
      this.priestKnockdownRemaining = BETA_TUNING.priest.knockdownSeconds
      this.setGuarding(false)
      this.receiveDamage(BETA_TUNING.priest.baseAttackDamage, 'priest')
    } else if (result.reason === 'dodge-perfect') {
      this.counterOpportunities.set('priest', command.at + BETA_TUNING.enemy.counterOpportunityMs)
      this.showStatus('Esquive parfaite : touchez à nouveau pour contre-attaquer le prêtre.')
    } else if (result.reason === 'dodge-succeeded') this.showStatus('Le chevalier évite les griffes.')
    this.refreshIncomingAttackWindow()
    return true
  }

  private receiveDamage(amount: number, source: 'enemy' | 'priest'): void {
    const now = performance.now()
    if (now <= this.dodgeInvulnerableUntil) return
    this.prayerAnimationRemaining = 0
    this.triggerImpact(this.player.position, true, '#a53a32')
    this.combo = createSwordComboState()
    const appliedDamage = this.guarding ? amount * BETA_TUNING.player.guardDamageMultiplier : amount
    this.state = takeDamage(this.state, appliedDamage)
    if (source === 'priest') this.state = changeImpurity(this.state, BETA_TUNING.impurity.priestHitPenalty)
    if (this.state.health > 0) {
      this.showStatus(this.guarding ? 'La garde amortit le coup.' : 'Le chevalier est touché.')
      return
    }
    if (this.state.phase === 'priest') {
      this.beginPriestEnding()
      return
    }
    const before = this.player.position.clone()
    const blockout = this.zones.get(this.state.zone)!
    const nearestThreat = this.enemies
      .filter(enemy => enemy.zone === this.state.zone && enemy.root.visible && enemy.state.phase !== 'defeated')
      .sort((a, b) => a.root.position.distanceToSquared(before) - b.root.position.distanceToSquared(before))[0]
    let away = nearestThreat ? before.clone().sub(nearestThreat.root.position).setY(0) : new THREE.Vector3(1, 0, 1)
    if (away.lengthSq() < 0.01) away.set(1, 0, 1)
    away.normalize().multiplyScalar(BETA_TUNING.player.respawnOffset)
    const location = before.add(away)
    const radius = BETA_TUNING.player.radius
    location.x = THREE.MathUtils.clamp(location.x, blockout.bounds.minX + radius, blockout.bounds.maxX - radius)
    location.z = THREE.MathUtils.clamp(location.z, blockout.bounds.minZ + radius, blockout.bounds.maxZ - radius)
    this.state = respawn(this.state)
    this.player.position.copy(location)
    this.player.scale.setScalar(1)
    this.respawnAnimation = BETA_TUNING.player.respawnAnimationSeconds
    this.respawnRecoverySeconds = BETA_TUNING.player.respawnAnimationSeconds
    this.dodgeInvulnerableUntil = now + BETA_TUNING.player.dodgeInvulnerabilityMs
    this.combatSilenceSeconds = 0
    this.showStatus('Le chevalier reprend son souffle, vivant, à quelques pas du lieu de sa chute.')
  }

  private knockPlayerBack(): void {
    const direction = this.player.position.clone().sub(this.priest.position).setY(0)
    if (direction.lengthSq() < 0.01) direction.set(1, 0, 0)
    direction.normalize().multiplyScalar(BETA_TUNING.priest.knockbackDistance)
    this.tryMove(direction.x, direction.z)
    this.respawnAnimation = BETA_TUNING.priest.knockbackAnimationSeconds
  }

  private beginPriestEnding(): void {
    this.mode = 'ending'
    this.priestDefeatCountdown = null
    this.priestKnockdownRemaining = 0
    this.prayerAnimationRemaining = 0
    this.playerDodge = null
    this.setGuarding(false)
    this.attackWindowSink(null)
    this.activeAttackerId = null
    this.priestEndingElapsed = 0
    this.priestBiteTriggered = false
    this.player.position.y = -0.22
    this.player.rotation.z = 0.68

    const direction = this.player.position.clone().sub(this.priest.position).setY(0)
    if (direction.lengthSq() < 0.01) direction.set(0, 0, 1)
    direction.normalize()
    this.priestEndingStart.copy(this.priest.position)
    this.priestEndingTarget.copy(this.player.position).addScaledVector(direction, -0.82)
    this.priestEndingTarget.y = 0
    this.priest.lookAt(this.player.position.x, 1, this.player.position.z)
  }

  private advancePriestEnding(dt: number): void {
    const previous = this.priestEndingElapsed
    this.priestEndingElapsed += dt
    const approach = THREE.MathUtils.smoothstep(this.priestEndingElapsed, 0, 1.2)
    this.priest.position.lerpVectors(this.priestEndingStart, this.priestEndingTarget, approach)
    this.priest.lookAt(this.player.position.x, 1, this.player.position.z)
    this.animatePriest(performance.now() * 0.001, 'attacking')

    if (!this.priestBiteTriggered && previous < 1.2 && this.priestEndingElapsed >= 1.2) {
      this.priestBiteTriggered = true
      const bite = this.player.position.clone()
      bite.y += 0.82
      this.effects.burst(bite, '#762722', 20, 3.6)
      if (!this.reducedMotion) this.cameraFollow.addShake(0.8)
    }
    if (this.priestEndingElapsed >= 8.5) this.finishAtWake()
  }

  private triggerImpact(position: THREE.Vector3, heavy = false, bloodColor: THREE.ColorRepresentation = '#762722'): void {
    const point = position.clone()
    point.y += 0.75
    this.effects.burst(point, bloodColor, heavy ? 12 : 7, heavy ? 5.8 : 4.2)
    this.effects.burst(point, '#d99c58', heavy ? 7 : 4, heavy ? 6.4 : 4.6)
    if (!this.reducedMotion) this.cameraFollow.addShake(heavy ? 0.95 : 0.68)
    this.hitstopSeconds = Math.max(this.hitstopSeconds, heavy ? 0.065 : 0.05)
  }

  private knockPriestBack(): void {
    const direction = this.priest.position.clone().sub(this.player.position).setY(0)
    if (direction.lengthSq() < 0.01) direction.set(1, 0, 0)
    direction.normalize().multiplyScalar(BETA_TUNING.enemy.knockbackDistance)
    const bounds = this.zones.get('catacombs')!.bounds
    const radius = BETA_TUNING.player.radius
    const destination = this.priest.position.clone().add(direction)
    destination.x = THREE.MathUtils.clamp(destination.x, bounds.minX + radius, bounds.maxX - radius)
    destination.z = THREE.MathUtils.clamp(destination.z, bounds.minZ + radius, bounds.maxZ - radius)
    const displacement = destination.sub(this.priest.position)
    this.priest.position.add(displacement)
  }

  private countNearbyEnemies(): number {
    return this.enemies.filter(enemy => enemy.zone === this.state.zone
      && enemy.root.visible
      && enemy.state.phase !== 'defeated'
      && enemy.root.position.distanceTo(this.player.position) <= BETA_TUNING.enemy.aggroDistance).length
  }

  private advanceImpurity(dt: number): void {
    if (this.state.phase === 'wake') return
    let rate = 0
    if (this.state.phase === 'priest') rate += BETA_TUNING.impurity.nearbyPerSecond * BETA_TUNING.impurity.priestIntensity
    for (const enemy of this.enemies) {
      if (enemy.zone !== this.state.zone || !enemy.root.visible || enemy.state.phase === 'defeated') continue
      const distance = enemy.root.position.distanceTo(this.player.position)
      if (distance > BETA_TUNING.enemy.aggroDistance) continue
      const kindWeight = enemy.kind === 'child-creature' ? BETA_TUNING.enemy.childThreatWeight : 1
      const proximity = 1 - distance / BETA_TUNING.enemy.aggroDistance
      rate += BETA_TUNING.impurity.nearbyPerSecond * kindWeight * (BETA_TUNING.impurity.proximityFloor + proximity)
      if (enemy.state.phase === 'telegraphing' || enemy.state.phase === 'attacking') rate += BETA_TUNING.impurity.activeCombatPerSecond * kindWeight
    }
    if (rate > 0) this.state = changeImpurity(this.state, rate * dt)
    else if (this.state.phase === 'exploration') this.state = changeImpurity(this.state, -BETA_TUNING.impurity.recoveryPerSecond * dt)
  }

  private applyZoneAtmosphere(zone: ZoneId): void {
    const atmosphere = ZONE_ATMOSPHERES[zone]
    this.atmosphere = atmosphere
    if (this.scene.background instanceof THREE.Color) this.scene.background.set(atmosphere.background)
    else this.scene.background = new THREE.Color(atmosphere.background)
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.set(atmosphere.fog)
      this.scene.fog.near = atmosphere.fogNear
      this.scene.fog.far = atmosphere.fogFar
    } else this.scene.fog = new THREE.Fog(atmosphere.fog, atmosphere.fogNear, atmosphere.fogFar)
    this.hemisphere.color.set(atmosphere.hemisphereSky)
    this.hemisphere.groundColor.set(atmosphere.hemisphereGround)
    this.keyLight.color.set(atmosphere.keyColor)
    this.keyLight.intensity = atmosphere.keyIntensity
  }

  private prayerPose(): number {
    if (this.prayerAnimationRemaining <= 0) return 0
    const duration = BETA_TUNING.impurity.prayerAnimationSeconds
    const progress = 1 - this.prayerAnimationRemaining / duration
    const ease = (value: number) => {
      const t = THREE.MathUtils.clamp(value, 0, 1)
      return t * t * (3 - 2 * t)
    }
    if (progress < 0.24) return ease(progress / 0.24)
    if (progress > 0.76) return 1 - ease((progress - 0.76) / 0.24)
    return 1
  }

  private advancePrayer(dt: number): void {
    if (this.prayerAnimationRemaining <= 0) return
    const duration = BETA_TUNING.impurity.prayerAnimationSeconds
    const elapsed = Math.min(dt, this.prayerAnimationRemaining)
    this.state = changeImpurity(this.state, -BETA_TUNING.impurity.prayerReduction * elapsed / duration)
    this.prayerAnimationRemaining = Math.max(0, this.prayerAnimationRemaining - elapsed)
  }

  private updateImpurityPresentation(): void {
    const impurity = this.state.impurity
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.far = Math.max(this.atmosphere.fogNear + 12, this.atmosphere.fogFar - impurity * 26)
    }
    this.hemisphere.intensity = Math.max(0.35, this.atmosphere.hemisphereIntensity - impurity * 0.38)
    this.keyLight.intensity = Math.max(this.atmosphere.keyIntensity * 0.55, this.atmosphere.keyIntensity - impurity * 0.32)
    if (impurity >= BETA_TUNING.impurity.highThreshold) {
      this.player.rotation.z = Math.sin(this.state.elapsed * 3.2) * 0.025
    } else this.player.rotation.z = 0
  }

  private tryBeginPriestFight(now: number): void {
    const blockout = this.zones.get('catacombs')!
    const priestPosition = blockout.priestPosition!
    if (this.player.position.distanceTo(priestPosition) > BETA_TUNING.priest.triggerDistance) return
    this.state = beginPriestFight({ ...this.state, nearbyEnemies: 1 })
    this.priest.visible = true
    this.priestCombat = createEnemyCombatState('priest', 1000, now)
    this.priestCombat = beginEnemyTelegraph(this.priestCombat, now, BETA_TUNING.priest.combat)
    this.activeAttackerId = 'priest'
    this.combatSilenceSeconds = 0
    this.showStatus('Le prêtre frappe le premier. La barre de vie est visible; le chevalier doit résister.')
  }

  private finishAtWake(): void {
    this.setGuarding(false)
    this.state = endBetaAtWake(this.state)
    this.mode = 'wake'
    this.attackWindowSink(null)
    this.activeAttackerId = null
  }

  private areAllVillageBeastsDefeated(): boolean {
    const villageBeastIds = this.enemies
      .filter(enemy => enemy.zone === 'village' && enemy.kind === 'beast')
      .map(enemy => enemy.id)
    return areAllEnemiesDefeated(this.state, villageBeastIds)
  }

  private showVillageWave(wave: number): boolean {
    const waveEnemies = this.enemies.filter(enemy => enemy.zone === 'village' && enemy.wave === wave)
    if (waveEnemies.length === 0) return false
    const activeVillageEnemy = this.enemies.find(enemy => enemy.id === this.activeAttackerId && enemy.zone === 'village')
    if (activeVillageEnemy && activeVillageEnemy.wave !== wave) {
      this.activeAttackerId = null
      this.attackWindowSink(null)
    }
    this.villageWaveIndex = wave
    for (const enemy of this.enemies) {
      if (enemy.zone === 'village') {
        enemy.root.visible = enemy.wave === wave && !this.state.defeatedEnemyIds.includes(enemy.id)
      }
    }
    this.showStatus(wave === 0
      ? 'Des bêtes surgissent dans une rue voisine de la place.'
      : 'Un nouveau groupe de bêtes surgit dans le village.')
    return true
  }

  private advanceVillageWaveIfDefeated(): void {
    if (this.state.zone !== 'village' || this.state.phase !== 'exploration' || this.villageWaveIndex < 0) return
    const currentWaveIds = this.enemies
      .filter(enemy => enemy.zone === 'village' && enemy.wave === this.villageWaveIndex)
      .map(enemy => enemy.id)
    if (currentWaveIds.length === 0 || !areAllEnemiesDefeated(this.state, currentWaveIds)) return
    const nextWave = this.villageWaveIndex + 1
    if (!this.showVillageWave(nextWave)) this.villageWaveIndex = nextWave
  }

  private canUsePassage(destination: ZoneId): boolean {
    return this.state.zone !== 'village' || destination !== 'woods' || this.areAllVillageBeastsDefeated()
  }

  private transitionTo(destination: ZoneId): void {
    if (!getZonePassage(this.state.zone, destination) || !this.canUsePassage(destination)) return
    const origin = this.state.zone
    this.attackWindowSink(null)
    this.activeAttackerId = null
    this.zones.get(origin)!.group.visible = false
    this.zones.get(destination)!.group.visible = true
    this.state = enterZone(this.state, destination)
    this.applyZoneAtmosphere(destination)
    const reverseExit = this.zones.get(destination)!.exits.find(exit => exit.destination === origin)
    if (reverseExit) {
      const towardInterior = new THREE.Vector3(-reverseExit.position.x, 0, -reverseExit.position.z)
      if (towardInterior.lengthSq() < 0.01) towardInterior.set(0, 0, origin === 'village' ? 1 : -1)
      towardInterior.normalize().multiplyScalar(BETA_TUNING.transition.spawnOffset)
      this.player.position.copy(reverseExit.position).add(towardInterior)
    } else this.player.position.copy(this.zones.get(destination)!.entry)
    this.cameraFollow.reset(this.player.position)
    this.showStatus(`Vous entrez dans : ${destination === 'woods' ? 'les bois sombres' : destination === 'church' ? 'la vieille église' : destination === 'catacombs' ? 'les catacombes' : 'le village'}.`)
  }

  private showStatus(text: string, durationMs = 2600): void {
    this.statusText = text
    this.statusUntil = performance.now() + durationMs
  }
}
