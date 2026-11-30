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
import type { GestureDirection } from '../ui/gesture-recognizer'

export type Mode = 'title' | 'playing' | 'paused' | 'wake'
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
    background: '#171614', fog: '#211f1c', fogNear: 30, fogFar: 70,
    hemisphereSky: '#c2bbb0', hemisphereGround: '#292521', hemisphereIntensity: 1.25,
    keyColor: '#d5c9b7', keyIntensity: 1.45,
  },
  woods: {
    background: '#0d1211', fog: '#151a19', fogNear: 12, fogFar: 48,
    hemisphereSky: '#8797a0', hemisphereGround: '#171916', hemisphereIntensity: 0.92,
    keyColor: '#aebac4', keyIntensity: 1.08,
  },
  church: {
    background: '#151413', fog: '#1d1b18', fogNear: 18, fogFar: 58,
    hemisphereSky: '#a7a198', hemisphereGround: '#201d1a', hemisphereIntensity: 1.02,
    keyColor: '#c9c2b6', keyIntensity: 1.28,
  },
  catacombs: {
    background: '#09090b', fog: '#100f12', fogNear: 6, fogFar: 34,
    hemisphereSky: '#788394', hemisphereGround: '#141212', hemisphereIntensity: 0.72,
    keyColor: '#9aa3b3', keyIntensity: 0.92,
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
  private readonly priestHealthBar = new THREE.Group()
  private readonly hemisphere: THREE.HemisphereLight
  private readonly keyLight: THREE.DirectionalLight
  private atmosphere = ZONE_ATMOSPHERES.village
  private readonly blockersForActiveZone: () => ZoneBlockout
  private attackWindowSink: AttackWindowSink = () => undefined
  private activeAttackerId: string | null = null
  private combo: SwordComboState = createSwordComboState()
  private readonly counterOpportunities = new Map<string, number>()
  private priestCombat: EnemyCombatState | null = null
  private priestDefeatCountdown: number | null = null
  private playerDodge: DodgeState | null = null
  private dodgeInvulnerableUntil = 0
  private combatSilenceSeconds = Number.POSITIVE_INFINITY
  private lastNearbyEnemyCount = 0
  private respawnAnimation = 0
  private villageWaveIndex = -1
  private statusText = ''
  private statusUntil = 0

  constructor(private readonly renderer: Renderer, private readonly input: Input) {
    this.scene.background = new THREE.Color('#211f1c')
    this.scene.fog = new THREE.Fog('#211f1c', 30, 70)
    this.hemisphere = new THREE.HemisphereLight('#c2bbb0', '#292521', 1.25)
    this.scene.add(this.hemisphere)
    this.keyLight = new THREE.DirectionalLight('#d5c9b7', 1.45)
    this.keyLight.position.set(-8, 15, 8)
    this.keyLight.castShadow = true
    this.scene.add(this.keyLight, this.keyLight.target)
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
    this.zones.get('catacombs')!.group.add(this.priestHealthBar)
    this.priest.visible = false
    this.priestHealthBar.visible = false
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
    this.priestHealthBar.position.copy(priestSpawn)
    this.priestHealthBar.position.y += 0.1
    this.updatePriestHealthBar()
    this.priest.visible = false
    this.priestHealthBar.visible = false
    this.mode = 'playing'
    this.cameraFollow.reset(this.player.position)
    this.input.endFrame()
  }

  get canPause(): boolean {
    return this.state.phase === 'exploration' && canPray(this.state, this.combatSilenceSeconds)
  }

  get canPrayNow(): boolean {
    return this.state.phase === 'priest' || canPray(this.state, this.combatSilenceSeconds)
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

  get priestHealthPercent(): number | null {
    return this.state.phase === 'priest' ? Math.max(0, Math.min(100, this.state.priestHealth / this.state.priestMaxHealth * 100)) : null
  }

  pause(): boolean {
    if (this.mode !== 'playing') return false
    if (!this.canPause) {
      this.showStatus('La pause et la prière ordinaire sont accessibles cinq secondes après la fin du combat proche.')
      return false
    }
    this.mode = 'paused'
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
    this.attackWindowSink(null)
    this.cameraFollow.reset(this.player.position)
  }

  interact(): void {
    if (this.mode !== 'playing' || this.state.phase !== 'exploration') return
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
    if (this.mode !== 'playing' || !this.canPrayNow) return false
    this.state = changeImpurity(this.state, -BETA_TUNING.impurity.prayerReduction)
    this.showStatus(this.state.phase === 'priest'
      ? 'Le chevalier plante son épée et prie, sans quitter le prêtre des yeux.'
      : 'Le chevalier plante son épée dans le sol et prie.')
    return true
  }

  handleCombatAction(command: CombatActionCommand): void {
    if (this.mode !== 'playing' || this.state.phase === 'wake') return
    if (command.action === 'dodge') this.beginDodge(command.direction, command.at)

    if (this.state.phase === 'priest' && command.action !== 'attack') {
      this.handlePriestCommand(command)
      return
    }

    if (command.action === 'attack') {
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
    if (this.mode !== 'playing') return
    const now = performance.now()
    if (this.input.consume('interact')) this.interact()
    const beforeMovement = this.player.position.clone()
    this.updateMovement(dt, now)
    if (this.state.zone === 'village' && this.state.phase === 'exploration' && this.villageWaveIndex === -1
      && this.player.position.distanceToSquared(beforeMovement) > 0.0001) {
      this.showVillageWave(0)
    }
    this.advanceEnemyCombat(now, dt)
    this.advanceVillageWaveIfDefeated()
    if (this.state.phase === 'exploration' && this.state.zone === 'catacombs') this.tryBeginPriestFight(now)

    const nearCount = this.countNearbyEnemies()
    if (nearCount > 0) this.combatSilenceSeconds = 0
    else if (this.lastNearbyEnemyCount > 0) this.combatSilenceSeconds = 0
    else if (Number.isFinite(this.combatSilenceSeconds)) this.combatSilenceSeconds += dt
    this.lastNearbyEnemyCount = nearCount

    this.state = { ...this.state, nearbyEnemies: this.state.phase === 'priest' ? 1 : nearCount }
    this.state = advanceTime(this.state, dt, BETA_TUNING.player.regenerationPerSecond)
    this.advanceImpurity(dt)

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
    if (this.priestDefeatCountdown !== null) {
      this.priestDefeatCountdown -= dt
      if (this.priestDefeatCountdown <= 0) this.finishAtWake()
    }
    this.updateImpurityPresentation()
  }

  render(frameSeconds: number): void {
    const aspect = (this.renderer.canvas.clientWidth || 1) / (this.renderer.canvas.clientHeight || 1)
    this.cameraFollow.update(this.player.position, frameSeconds, false, false, aspect)
    this.renderer.render(this.scene, this.camera)
  }

  private resetRuntime(): void {
    this.attackWindowSink(null)
    this.activeAttackerId = null
    this.combo = createSwordComboState()
    this.counterOpportunities.clear()
    this.priestCombat = null
    this.priestDefeatCountdown = null
    this.combatSilenceSeconds = Number.POSITIVE_INFINITY
    this.lastNearbyEnemyCount = 0
    this.respawnAnimation = 0
    this.villageWaveIndex = -1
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
    this.buildTemporaryEnemy(root, spawn.kind)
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

  private buildTemporaryEnemy(root: THREE.Group, kind: PlaceholderEnemySpawn['kind']): void {
    const hide = new THREE.MeshStandardMaterial({ color: '#282622', roughness: 1 })
    const bodyMat = new THREE.MeshStandardMaterial({
      color: kind === 'beast' ? '#48413b' : '#514844',
      roughness: 0.96,
      ...getSurfaceMaps(kind === 'beast' ? 'hide' : 'cloth', 1.5, 1.5),
    })
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#050505', emissive: '#120807', emissiveIntensity: 0.4 })
    const scale = kind === 'child-creature' ? 0.78 : 1
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48 * scale, 1), bodyMat)
    body.position.y = 0.62 * scale
    body.scale.set(0.9, 1.1, 1.3)
    body.castShadow = true
    root.add(body)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24 * scale, 8, 6), bodyMat)
    head.position.set(0, 1.14 * scale, -0.18 * scale)
    head.castShadow = true
    root.add(head)
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055 * scale, 6, 4), eyeMat)
      eye.position.set(side * 0.095 * scale, 1.17 * scale, -0.385 * scale)
      root.add(eye)
    }
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.62 * scale, 16), new THREE.MeshBasicMaterial({ color: '#090908', transparent: true, opacity: 0.32 }))
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.02
    root.add(shadow)
    // Thin dark marks are provisional signs of infected veins, not a final creature design.
    for (const x of [-0.17, 0.12]) {
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42 * scale, 0.04), hide)
      vein.position.set(x, 0.68 * scale, 0.18)
      vein.rotation.z = x * 1.8
      root.add(vein)
    }
  }

  /** Neutral geometric knight blockout; detailed armor, face and portrait remain for the art phase. */
  private buildTemporaryKnight(): void {
    const armor = new THREE.MeshStandardMaterial({
      color: '#77736d', roughness: 0.92, metalness: 0.08, ...getSurfaceMaps('iron', 1.5, 1.5),
    })
    const leather = new THREE.MeshStandardMaterial({ color: '#49372d', roughness: 1, ...getSurfaceMaps('leather', 1, 1) })
    const shadow = new THREE.MeshBasicMaterial({ color: '#11100f', transparent: true, opacity: 0.35 })
    const flame = new THREE.MeshStandardMaterial({ color: '#f2a24f', emissive: '#f56b2a', emissiveIntensity: 1.2, roughness: 0.8 })

    const groundShadow = new THREE.Mesh(new THREE.CircleGeometry(0.58, 20), shadow)
    groundShadow.rotation.x = -Math.PI / 2
    groundShadow.position.y = 0.025
    this.player.add(groundShadow)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.82, 0.38), armor)
    torso.position.y = 1.08
    torso.castShadow = true
    this.player.add(torso)
    const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.24, 0.42), armor)
    shoulders.position.y = 1.48
    shoulders.castShadow = true
    this.player.add(shoulders)
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.38, 3, 6), armor)
      arm.position.set(side * 0.48, 1.13, 0)
      arm.rotation.z = side * -0.12
      arm.castShadow = true
      this.player.add(arm)
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.45, 3, 6), armor)
      leg.position.set(side * 0.19, 0.43, 0)
      leg.castShadow = true
      this.player.add(leg)
    }
    const helmet = new THREE.Mesh(new THREE.DodecahedronGeometry(0.27, 0), armor)
    helmet.position.y = 1.78
    helmet.scale.set(0.9, 1.05, 0.9)
    helmet.castShadow = true
    this.player.add(helmet)
    const sword = new THREE.Group()
    sword.position.set(0.58, 0.92, -0.08)
    sword.rotation.z = -0.22
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.78, 0.045), armor)
    blade.position.y = 0.42
    sword.add(blade)
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.09), armor)
    guard.position.y = 0.05
    sword.add(guard)
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.24, 6), leather)
    hilt.position.y = -0.1
    sword.add(hilt)
    const flameTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), flame)
    flameTip.position.set(0, 0.83, 0)
    sword.add(flameTip)
    const light = new THREE.PointLight('#ef8e4a', 1.2, 5)
    light.position.copy(flameTip.position)
    sword.add(light)
    sword.traverse(object => { if ((object as THREE.Mesh).isMesh) (object as THREE.Mesh).castShadow = true })
    this.player.add(sword)
  }

  private buildPriestPlaceholder(): void {
    const robe = new THREE.MeshStandardMaterial({ color: '#b9b5aa', roughness: 1, ...getSurfaceMaps('cloth', 2, 2) })
    const skin = new THREE.MeshStandardMaterial({ color: '#77706a', roughness: 1, ...getSurfaceMaps('bone', 1, 1) })
    const red = new THREE.MeshStandardMaterial({ color: '#8d1110', emissive: '#6f0808', emissiveIntensity: 0.8 })
    const robeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 1.75, 7), robe)
    robeBody.position.y = 0.92
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), skin)
    head.position.y = 2.05
    this.priest.add(robeBody, head)
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 4), red)
      eye.position.set(side * 0.12, 2.08, -0.275)
      this.priest.add(eye)
    }
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 18), new THREE.MeshBasicMaterial({ color: '#120b0a', transparent: true, opacity: 0.48 }))
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.025
    this.priest.add(shadow)
    this.priest.position.copy(this.zones.get('catacombs')!.priestPosition!)
    this.priest.traverse(object => { if ((object as THREE.Mesh).isMesh) (object as THREE.Mesh).castShadow = true })

    const background = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.13, 0.12), new THREE.MeshBasicMaterial({ color: '#211e1c' }))
    background.position.set(0, 2.95, 0)
    const fill = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.075, 0.14), new THREE.MeshBasicMaterial({ color: '#a24437' }))
    fill.name = 'priest-health-fill'
    fill.position.set(0, 2.95, -0.02)
    this.priestHealthBar.add(background, fill)
    this.priestHealthBar.position.copy(this.priest.position)
    this.priestHealthBar.position.y += 0.1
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
  }

  private advanceEnemyCombat(now: number, dt: number): void {
    for (const enemy of this.enemies) {
      if (!enemy.root.visible) continue
      if (enemy.state.phase === 'defeated') continue
      const inCurrentZone = enemy.zone === this.state.zone
      const previous = enemy.state
      const next = advanceEnemyCombat(previous, now, BETA_TUNING.enemy.combat)
      enemy.state = next
      enemy.root.scale.y = next.phase === 'telegraphing' ? 0.72 : 1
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
        const old = enemy.root.position.clone()
        enemy.root.position.x += delta.x * BETA_TUNING.enemy.movementSpeed * dt
        enemy.root.position.z += delta.z * BETA_TUNING.enemy.movementSpeed * dt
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
        enemy.root.scale.y = 0.72
        activeCount += 1
      }
    }

    if (this.state.phase === 'priest' && this.priestCombat && this.priestDefeatCountdown === null) {
      this.advancePriestCombat(now)
    } else if (this.state.phase === 'priest' && this.priestCombat && this.priestDefeatCountdown !== null) {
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
      const lucky = recordKnightHit(this.state, Math.random())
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
      this.updatePriestHealthBar()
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
      this.showStatus('Parade réussie : touchez à nouveau pour contre-attaquer le prêtre.')
    }
    else if (result.reason === 'parry-missed') {
      this.showStatus('Le prêtre projette le chevalier et attend qu’il se relève.')
      this.knockPlayerBack()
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
    this.combo = createSwordComboState()
    this.state = takeDamage(this.state, amount)
    if (source === 'priest') this.state = changeImpurity(this.state, BETA_TUNING.impurity.priestHitPenalty)
    if (this.state.health > 0) {
      this.showStatus('Le chevalier est touché.')
      return
    }
    if (this.state.phase === 'priest') {
      this.finishAtWake()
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
    this.priestHealthBar.position.add(displacement)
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
    this.priestHealthBar.visible = true
    this.priestCombat = createEnemyCombatState('priest', 1000, now)
    this.priestCombat = beginEnemyTelegraph(this.priestCombat, now, BETA_TUNING.priest.combat)
    this.activeAttackerId = 'priest'
    this.combatSilenceSeconds = 0
    this.showStatus('Le prêtre frappe le premier. La barre de vie est visible; le chevalier doit résister.')
  }

  private updatePriestHealthBar(): void {
    const fill = this.priestHealthBar.getObjectByName('priest-health-fill') as THREE.Mesh | undefined
    if (fill) fill.scale.x = Math.max(0.01, this.state.priestHealth / this.state.priestMaxHealth)
  }

  private finishAtWake(): void {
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

