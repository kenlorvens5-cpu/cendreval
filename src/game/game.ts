import * as THREE from 'three'
import type { GestureDirection } from '../ui/gesture-recognizer'
import { Input } from '../engine/input'
import { Renderer } from '../engine/renderer'
import { FollowCamera } from './camera'
import { BETA_TUNING } from './beta-tuning'
import {
  advanceEnemyCombat, beginEnemyTelegraph, createEnemyCombatState,
  hasUnansweredAttackExpired, resolveCombatCommand, type EnemyCombatState,
} from './combat-core'
import type { CombatActionCommand, IncomingAttackWindow } from './combat-input'
import {
  advanceTime, areAllEnemiesDefeated, beginPriestFight, breakPot, canPray,
  changeImpurity, createBetaState, defeatEnemy, endBetaAtWake, enterZone,
  recordKnightHit, respawn, takeDamage, type BetaState, type ZoneId,
} from './rules'
import { buildZoneBlockout, type PlaceholderEnemySpawn, type ZoneBlockout } from './zone-blockout'

type GameMode = 'title' | 'playing' | 'paused' | 'wake'
type Enemy = { zone: ZoneId; spawn: PlaceholderEnemySpawn; root: THREE.Group; combat: EnemyCombatState }
type Pot = { zone: ZoneId; id: string; root: THREE.Group }

const PLAYER_RADIUS = BETA_TUNING.player.radius

/** Fixed-camera runtime for the Cendreval first-part blockout. Geometry remains temporary. */
export class Game {
  mode: GameMode = 'title'
  state: BetaState = createBetaState()
  readonly scene = new THREE.Scene()
  private readonly followCamera = new FollowCamera()
  readonly camera = this.followCamera.camera
  readonly player = new THREE.Group()

  private zone!: ZoneBlockout
  private readonly zoneGroups = new Map<ZoneId, ZoneBlockout>()
  private readonly enemies = new Map<string, Enemy>()
  private readonly pots = new Map<string, Pot>()
  private readonly commands: CombatActionCommand[] = []
  private attackWindowSink?: (window: IncomingAttackWindow | null) => void
  private playerPosition = new THREE.Vector3()
  private combatEndedAt = 0
  private activeCount = 0
  private villageWave = -1
  private villageExplorationStarted = false
  private priestCombat?: EnemyCombatState
  private priestMesh?: THREE.Group
  private priestDefeatAt: number | null = null
  private message = ''
  private messageUntil = 0
  private dodgeInvulnerableUntil = 0
  private staggerUntil = 0

  constructor(private readonly renderer: Renderer, private readonly input: Input) {
    this.scene.background = new THREE.Color('#211f1c')
    this.scene.fog = new THREE.Fog('#211f1c', 26, 68)
    this.scene.add(new THREE.HemisphereLight('#b8ada0', '#211d1a', 1.5))
    const sun = new THREE.DirectionalLight('#d7c3a7', 2.1)
    sun.position.set(-8, 18, 10)
    sun.castShadow = true
    if (Number.isFinite(renderer.shadowMapSize)) sun.shadow.mapSize.set(renderer.shadowMapSize, renderer.shadowMapSize)
    this.scene.add(sun)
    this.buildKnight()
    this.followCamera.reset(new THREE.Vector3())
    this.scene.add(this.camera)
    this.setZone('village', null)
  }

  get canPause(): boolean {
    return this.mode === 'playing' && this.state.nearbyEnemies === 0
      && this.state.elapsed - this.combatEndedAt >= 5
  }

  get canPrayNow(): boolean {
    return this.state.phase === 'priest'
      || canPray(this.state, this.state.elapsed - this.combatEndedAt)
  }

  get interactionPrompt(): string | null {
    this.playerPosition.copy(this.player.position)
    if (this.mode !== 'playing') return null
    const pot = this.nearestPot()
    if (pot && pot.distance <= BETA_TUNING.pot.breakDistance) return 'Briser le pot — récupérer de la vie'
    if (this.state.phase === 'priest') return null
    const exit = this.nearestExit()
    if (!exit || exit.distance > BETA_TUNING.transition.interactDistance) return null
    if (this.state.zone === 'village' && exit.destination === 'woods' && !this.villageGateOpen) {
      return 'Vaincre toutes les bêtes pour suivre les traces vers les bois'
    }
    return exit.destination === 'woods' ? 'Suivre les traces vers les bois' : 'Continuer vers ' + this.zoneName(exit.destination)
  }

  get currentStatusMessage(): string {
    return performance.now() < this.messageUntil ? this.message : ''
  }

  get priestHealthPercent(): number | null {
    return this.state.phase === 'priest' ? this.state.priestHealth / this.state.priestMaxHealth * 100 : null
  }

  private get villageGateOpen(): boolean {
    const ids = this.zoneGroups.get('village')?.enemies.map(enemy => enemy.id) ?? []
    return areAllEnemiesDefeated(this.state, ids)
  }

  setAttackWindowSink(sink: (window: IncomingAttackWindow | null) => void): void {
    this.attackWindowSink = sink
  }

  start(): void {
    if (this.zone) this.scene.remove(this.zone.group)
    this.zoneGroups.clear()
    this.enemies.clear()
    this.pots.clear()
    this.priestMesh = undefined
    this.state = createBetaState()
    this.mode = 'playing'
    this.villageWave = -1
    this.villageExplorationStarted = false
    this.combatEndedAt = 0
    this.activeCount = 0
    this.commands.length = 0
    this.priestCombat = undefined
    this.priestDefeatAt = null
    this.setZone('village', null)
  }

  pause(): boolean {
    if (!this.canPause) return false
    this.mode = 'paused'
    return true
  }

  resume(): void {
    if (this.mode === 'paused') this.mode = 'playing'
  }

  toTitle(): void {
    this.mode = 'title'
    this.input.unlockPointer()
  }

  handleCombatAction(command: CombatActionCommand): void {
    if (this.mode === 'playing') this.commands.push(command)
  }

  interact(): void {
    this.playerPosition.copy(this.player.position)
    if (this.mode !== 'playing') return
    const pot = this.nearestPot()
    if (pot && pot.distance <= BETA_TUNING.pot.breakDistance) {
      const result = breakPot(this.state, pot.pot.id, BETA_TUNING.pot.healing)
      this.state = result.state
      if (result.broken) {
        this.scene.remove(pot.pot.root)
        this.pots.delete(pot.pot.id)
        this.setMessage('Le pot restaure une partie de votre vie.')
      }
      return
    }
    const exit = this.nearestExit()
    if (!exit || exit.distance > BETA_TUNING.transition.interactDistance) return
    if (this.state.zone === 'village' && exit.destination === 'woods' && !this.villageGateOpen) {
      this.setMessage('Les bêtes du village doivent être vaincues avant d’ouvrir la route.')
      return
    }
    const previousZone = this.state.zone
    this.setZone(exit.destination, previousZone)
    this.state = enterZone(this.state, exit.destination)
  }

  pray(): void {
    if (!this.canPrayNow || this.mode !== 'playing') return
    this.state = changeImpurity(this.state, -BETA_TUNING.impurity.prayerReduction)
    this.setMessage(this.state.phase === 'priest'
      ? 'Le chevalier plante son épée et prie sous la menace.'
      : 'Le chevalier prie; la pression de l’impureté s’allège.')
  }

  step(dt: number): void {
    if (this.mode !== 'playing') return
    this.playerPosition.copy(this.player.position)
    const now = performance.now()
    const moving = Math.hypot(this.input.move.x, this.input.move.y) > 0.06
    if (this.state.zone === 'village' && moving && !this.villageExplorationStarted) {
      this.villageExplorationStarted = true
      this.villageWave = 0
      this.spawnVillageWave()
    }
    if (this.input.consume('confirm')) this.commands.push({ action: 'attack', at: now })
    if (this.input.consume('dash')) this.dodge('up', now)

    if (now >= this.staggerUntil) this.movePlayer(dt, this.input.move.x, this.input.move.y)
    this.processCommands(now)
    this.updateEnemies(dt, now)
    this.updatePriest(dt, now)
    this.updateImpurity(dt)
    this.updateNearbyCount()
    this.state = advanceTime(this.state, dt, BETA_TUNING.player.regenerationPerSecond)

    if (this.state.health <= 0) {
      if (this.state.phase === 'priest') this.beginForcedDefeat(now)
      else this.respawnPlayer()
    }
    if (this.priestDefeatAt !== null && now >= this.priestDefeatAt) {
      this.state = endBetaAtWake(this.state)
      this.mode = 'wake'
      this.attackWindowSink?.(null)
    }
    this.updateAttackWindow()
  }

  render(frameSeconds: number): void {
    const canvas = this.renderer.canvas
    const width = canvas.clientWidth || window.innerWidth
    const height = canvas.clientHeight || window.innerHeight
    this.followCamera.update(this.playerPosition, frameSeconds, false, false, width / Math.max(1, height))
    this.renderer.render(this.scene, this.camera)
  }

  private buildKnight(): void {
    const armor = new THREE.MeshStandardMaterial({ color: '#6d6254', roughness: 0.85, metalness: 0.25 })
    const dark = new THREE.MeshStandardMaterial({ color: '#282522', roughness: 0.9 })
    const flame = new THREE.MeshStandardMaterial({ color: '#ff9b43', emissive: '#e85e1d', emissiveIntensity: 2.2 })
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.58, 4, 8), armor)
    torso.position.y = 0.85
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 8), dark)
    head.position.y = 1.55
    const helmet = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.55, 8), armor)
    helmet.position.y = 1.8
    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.85, 0.12), armor)
    sword.position.set(0.48, 0.9, -0.12)
    sword.rotation.z = -0.22
    const light = new THREE.PointLight('#ff6d2d', 1.5, 5)
    light.position.set(0.48, 1.5, -0.12)
    const spark = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 7), flame)
    spark.position.set(0.48, 1.8, -0.12)
    this.player.add(torso, head, helmet, sword, light, spark)
    this.scene.add(this.player)
  }

  private setZone(id: ZoneId, from: ZoneId | null): void {
    if (this.zone) this.scene.remove(this.zone.group)
    this.zone = this.zoneGroups.get(id) ?? buildZoneBlockout(id)
    this.zoneGroups.set(id, this.zone)
    this.scene.add(this.zone.group)
    const entry = from ? this.zone.exits.find(exit => exit.destination === from)?.position : undefined
    this.playerPosition.copy(entry ?? this.zone.entry)
    this.player.position.copy(this.playerPosition)
    this.scene.background = new THREE.Color(id === 'catacombs' ? '#11100f' : id === 'woods' ? '#191b18' : '#211f1c')
    this.scene.fog = new THREE.Fog(this.scene.background as THREE.Color, 26, 68)
    this.spawnPots()
    if (id === 'village') {
      if (this.villageExplorationStarted && this.villageWave >= 0) this.spawnVillageWave()
    } else {
      for (const spawn of this.zone.enemies) this.spawnEnemy(id, spawn)
      if (id === 'catacombs') this.ensurePriest()
    }
  }

  private spawnVillageWave(): void {
    if (this.villageWave < 0) return
    for (const spawn of this.zone.enemies.filter(enemy => enemy.wave === this.villageWave)) {
      this.spawnEnemy('village', spawn)
    }
  }

  private spawnEnemy(zone: ZoneId, spawn: PlaceholderEnemySpawn): void {
    if (this.enemies.has(spawn.id) || this.state.defeatedEnemyIds.includes(spawn.id)) return
    const root = new THREE.Group()
    root.name = spawn.id
    const material = new THREE.MeshStandardMaterial({ color: spawn.kind === 'child-creature' ? '#393434' : '#292723', roughness: 0.94 })
    const eyes = new THREE.MeshStandardMaterial({ color: '#070707', emissive: '#3e0908', emissiveIntensity: 0.8 })
    const body = new THREE.Mesh(new THREE.SphereGeometry(spawn.kind === 'child-creature' ? 0.42 : 0.55, 10, 8), material)
    body.position.y = 0.55
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.08), eyes)
    face.position.set(0, 0.72, -0.48)
    root.add(body, face)
    root.position.copy(spawn.position)
    this.zone.group.add(root)
    this.enemies.set(spawn.id, {
      zone,
      spawn,
      root,
      combat: createEnemyCombatState(spawn.id, BETA_TUNING.enemy.health, performance.now()),
    })
  }

  private spawnPots(): void {
    for (const spawn of this.zone.pots) {
      if (this.pots.has(spawn.id) || this.state.brokenPotIds.includes(spawn.id)) continue
      const root = new THREE.Group()
      const clay = new THREE.MeshStandardMaterial({ color: '#684b3b', roughness: 0.9 })
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.75, 8), clay)
      pot.position.y = 0.38
      root.add(pot)
      root.position.copy(spawn.position)
      this.zone.group.add(root)
      this.pots.set(spawn.id, { zone: this.zone.id, id: spawn.id, root })
    }
  }

  private movePlayer(dt: number, x: number, y: number): void {
    const length = Math.hypot(x, y)
    if (length > 1) { x /= length; y /= length }
    const penalty = this.state.impurity >= BETA_TUNING.impurity.highThreshold ? BETA_TUNING.impurity.maxMovePenalty : 0
    const distance = BETA_TUNING.player.moveSpeed * (1 - penalty) * dt
    const nextX = this.playerPosition.x + x * distance
    const nextZ = this.playerPosition.z - y * distance
    this.playerPosition.x = this.resolveAxis(nextX, this.playerPosition.z, true)
    this.playerPosition.z = this.resolveAxis(nextZ, this.playerPosition.x, false)
    this.player.position.copy(this.playerPosition)
  }

  private resolveAxis(value: number, fixed: number, xAxis: boolean): number {
    const min = xAxis ? this.zone.bounds.minX : this.zone.bounds.minZ
    const max = xAxis ? this.zone.bounds.maxX : this.zone.bounds.maxZ
    let result = THREE.MathUtils.clamp(value, min + PLAYER_RADIUS, max - PLAYER_RADIUS)
    for (const b of this.zone.blockers) {
      const overlaps = xAxis
        ? fixed > b.minZ - PLAYER_RADIUS && fixed < b.maxZ + PLAYER_RADIUS && result + PLAYER_RADIUS > b.minX && result - PLAYER_RADIUS < b.maxX
        : fixed > b.minX - PLAYER_RADIUS && fixed < b.maxX + PLAYER_RADIUS && result + PLAYER_RADIUS > b.minZ && result - PLAYER_RADIUS < b.maxZ
      if (!overlaps) continue
      if (xAxis) result = value > this.playerPosition.x ? b.minX - PLAYER_RADIUS : b.maxX + PLAYER_RADIUS
      else result = value > this.playerPosition.z ? b.minZ - PLAYER_RADIUS : b.maxZ + PLAYER_RADIUS
    }
    return result
  }

  private updateEnemies(dt: number, now: number): void {
    const nearby = [...this.enemies.values()]
      .filter(enemy => enemy.zone === this.state.zone && enemy.root.visible)
      .sort((a, b) => a.root.position.distanceTo(this.playerPosition) - b.root.position.distanceTo(this.playerPosition))
    let concurrentAttacks = nearby.filter(enemy =>
      enemy.combat.phase === 'telegraphing' || enemy.combat.phase === 'attacking').length

    for (const enemy of nearby) {
      const distance = enemy.root.position.distanceTo(this.playerPosition)
      if (enemy.combat.phase === 'waiting' && distance <= BETA_TUNING.enemy.aggroDistance
        && concurrentAttacks < BETA_TUNING.enemy.maxConcurrentAttacks) {
        enemy.combat = beginEnemyTelegraph(enemy.combat, now, BETA_TUNING.enemy.combat)
        concurrentAttacks += 1
      }
      const previous = enemy.combat
      enemy.combat = advanceEnemyCombat(enemy.combat, now, BETA_TUNING.enemy.combat)
      if (hasUnansweredAttackExpired(previous, enemy.combat) && distance <= BETA_TUNING.enemy.hitDistance) {
        this.hurtPlayer(BETA_TUNING.enemy.attackDamage, enemy.root.position, now)
      }
      if (enemy.combat.phase === 'waiting' && distance > BETA_TUNING.enemy.attackDistance) {
        const toward = this.playerPosition.clone().sub(enemy.root.position).setY(0).normalize()
        const pace = enemy.spawn.kind === 'child-creature'
          ? BETA_TUNING.enemy.movementSpeed * BETA_TUNING.enemy.childThreatWeight
          : BETA_TUNING.enemy.movementSpeed
        enemy.root.position.addScaledVector(toward, pace * dt)
      }
      const body = enemy.root.children[0]
      if (body) body.scale.setScalar(enemy.combat.phase === 'telegraphing' ? 1.12 : enemy.combat.phase === 'attacking' ? 0.9 : 1)
    }
  }

  private processCommands(now: number): void {
    while (this.commands.length) {
      const command = this.commands.shift()!
      if (command.action === 'dodge') this.dodge(command.direction, command.at)
      if (this.state.phase === 'priest' && this.priestCombat) {
        this.resolvePriestCommand(command, now)
        continue
      }
      const targets = [...this.enemies.values()]
        .filter(enemy => enemy.zone === this.state.zone)
        .sort((a, b) => a.root.position.distanceTo(this.playerPosition) - b.root.position.distanceTo(this.playerPosition))
      const targetId = 'targetId' in command ? command.targetId : undefined
      const enemy = targetId
        ? targets.find(item => item.spawn.id === targetId)
        : command.action === 'attack'
          ? targets.find(item => item.root.position.distanceTo(this.playerPosition) <= BETA_TUNING.enemy.hitDistance)
          : targets.find(item => item.combat.incomingAttackWindow !== null)
      if (!enemy) continue
      const resolution = resolveCombatCommand(enemy.combat, { ...command, at: Math.max(command.at, enemy.combat.updatedAt) }, BETA_TUNING.enemy.combat)
      enemy.combat = resolution.state
      if (resolution.status === 'resolved' && resolution.defeatedEnemyId) {
        this.state = defeatEnemy(this.state, resolution.defeatedEnemyId)
        this.zone.group.remove(enemy.root)
        this.enemies.delete(resolution.defeatedEnemyId)
      } else if (resolution.status === 'resolved') {
        if (command.action === 'parry' && resolution.state.incomingAttackResult === 'hit') {
          this.hurtPlayer(BETA_TUNING.enemy.attackDamage, enemy.root.position, now)
        }
        this.setMessage(command.action === 'parry' ? 'Parade résolue.' : command.action === 'dodge' ? 'Esquive.' : 'Le coup atteint la bête.')
      } else if (command.action === 'parry' && enemy.combat.phase === 'attacking') {
        this.hurtPlayer(BETA_TUNING.enemy.attackDamage, enemy.root.position, now)
      }
    }
  }

  private resolvePriestCommand(command: CombatActionCommand, now: number): void {
    if (!this.priestCombat || this.priestDefeatAt !== null) return
    const range = command.action === 'attack' ? BETA_TUNING.priest.attackDistance : BETA_TUNING.priest.triggerDistance
    if (this.priestMesh && this.playerPosition.distanceTo(this.priestMesh.position) > range) {
      this.setMessage('Le prêtre est hors de portée.')
      return
    }
    const timing = this.priestTuning()
    const result = resolveCombatCommand(
      this.priestCombat,
      { ...command, at: Math.max(command.at, this.priestCombat.updatedAt) },
      timing,
    )
    this.priestCombat = result.state
    if (command.action === 'attack' && result.status === 'resolved') {
      const hit = recordKnightHit(this.state, Math.random())
      this.state = hit.state
      if (hit.luckyHit) {
        this.setMessage('Le prêtre vacille, puis devient plus agressif.')
        this.beginForcedDefeat(now)
      } else {
        const ordinaryDamage = this.state.priestMaxHealth * BETA_TUNING.priest.ordinaryHitPercent / 100
        this.state = { ...hit.state, priestHealth: Math.max(1, hit.state.priestHealth - ordinaryDamage) }
      }
    } else if (command.action === 'parry' && (result.status !== 'resolved' || result.state.incomingAttackResult === 'hit')) {
      this.hurtPlayer(
        this.state.priestAggressive ? BETA_TUNING.priest.aggressiveAttackDamage : BETA_TUNING.priest.baseAttackDamage,
        this.priestMesh?.position ?? this.playerPosition,
        now,
        BETA_TUNING.priest.knockbackDistance,
        BETA_TUNING.priest.knockbackAnimationSeconds,
      )
    }
  }

  private priestTuning() {
    const base = BETA_TUNING.priest.combat
    if (!this.state.priestAggressive) return base
    return {
      ...base,
      telegraphMs: Math.max(BETA_TUNING.priest.minimumAggressiveTelegraphMs, base.telegraphMs * BETA_TUNING.priest.aggressiveTelegraphScale),
      recoveryMs: Math.max(BETA_TUNING.priest.minimumAggressiveRecoveryMs, base.recoveryMs * BETA_TUNING.priest.aggressiveRecoveryScale),
    }
  }

  private dodge(direction: GestureDirection | 'up', now: number): void {
    const vectors: Record<GestureDirection | 'up', [number, number]> = {
      right: [1, 0], 'up-right': [1, -1], up: [0, -1], 'up-left': [-1, -1],
      left: [-1, 0], 'down-left': [-1, 1], down: [0, 1], 'down-right': [1, 1],
    }
    const [x, z] = vectors[direction]
    const length = Math.hypot(x, z) || 1
    const distance = BETA_TUNING.player.dodgeDistance
    const nextX = this.playerPosition.x + x / length * distance
    const nextZ = this.playerPosition.z + z / length * distance
    this.playerPosition.x = this.resolveAxis(nextX, this.playerPosition.z, true)
    this.playerPosition.z = this.resolveAxis(nextZ, this.playerPosition.x, false)
    this.player.position.copy(this.playerPosition)
    this.dodgeInvulnerableUntil = now + BETA_TUNING.player.dodgeInvulnerabilityMs
  }

  receiveDamage(amount: number, source: 'enemy' | 'priest'): void {
    const now = performance.now()
    const from = source === 'priest'
      ? this.priestMesh?.position ?? this.playerPosition
      : [...this.enemies.values()].find(enemy => enemy.zone === this.state.zone)?.root.position ?? this.playerPosition
    this.hurtPlayer(
      amount,
      from,
      now,
      source === 'priest' ? BETA_TUNING.priest.knockbackDistance : BETA_TUNING.enemy.knockbackDistance,
      source === 'priest' ? BETA_TUNING.priest.knockbackAnimationSeconds : 0,
    )
    if (this.state.health <= 0) {
      if (this.state.phase === 'priest') this.beginForcedDefeat(now)
      else this.respawnPlayer()
    }
  }

  private hurtPlayer(
    amount: number,
    from: THREE.Vector3,
    now: number,
    knockbackDistance: number = BETA_TUNING.enemy.knockbackDistance,
    staggerSeconds = 0,
  ): void {
    if (now < this.dodgeInvulnerableUntil) return
    this.state = takeDamage(this.state, amount)
    const away = this.playerPosition.clone().sub(from).setY(0)
    if (away.lengthSq() > 0.001) {
      away.normalize().multiplyScalar(knockbackDistance)
      this.playerPosition.add(away)
      this.player.position.copy(this.playerPosition)
    }
    if (staggerSeconds > 0) this.staggerUntil = Math.max(this.staggerUntil, now + staggerSeconds * 1000)
    this.setMessage('Le chevalier est blessé.')
  }

  private updatePriest(dt: number, now: number): void {
    const spawn = this.zone.priestPosition
    if (!spawn || this.state.zone !== 'catacombs') return
    this.ensurePriest()
    if (this.state.phase === 'exploration' && this.playerPosition.distanceTo(spawn) <= BETA_TUNING.priest.triggerDistance) {
      this.state = beginPriestFight(this.state)
      this.priestCombat = createEnemyCombatState('priest', this.state.priestMaxHealth, now)
      this.setMessage('Le prêtre se dresse devant le chevalier.')
    }
    if (this.state.phase !== 'priest' || !this.priestCombat) return
    const distance = this.priestMesh?.position.distanceTo(this.playerPosition) ?? Infinity
    if (this.priestCombat.phase === 'waiting' && distance <= BETA_TUNING.priest.attackDistance) {
      this.priestCombat = beginEnemyTelegraph(this.priestCombat, now, this.priestTuning())
    }
    const previous = this.priestCombat
    this.priestCombat = advanceEnemyCombat(this.priestCombat, now, this.priestTuning())
    if (hasUnansweredAttackExpired(previous, this.priestCombat) && distance <= BETA_TUNING.priest.attackDistance) {
      this.hurtPlayer(
        this.state.priestAggressive ? BETA_TUNING.priest.aggressiveAttackDamage : BETA_TUNING.priest.baseAttackDamage,
        this.priestMesh?.position ?? spawn,
        now,
        BETA_TUNING.priest.knockbackDistance,
        BETA_TUNING.priest.knockbackAnimationSeconds,
      )
    }
    if (this.priestMesh) this.priestMesh.rotation.y += dt * 0.2
  }

  private ensurePriest(): void {
    if (this.priestMesh || !this.zone.priestPosition) return
    this.priestMesh = new THREE.Group()
    const robe = new THREE.Mesh(new THREE.ConeGeometry(0.78, 1.9, 8), new THREE.MeshStandardMaterial({ color: '#ded7cb', roughness: 0.8 }))
    robe.position.y = 0.95
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), new THREE.MeshStandardMaterial({ color: '#5e3330', emissive: '#34100e', emissiveIntensity: 0.5 }))
    face.position.y = 1.95
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.08, 0.05), new THREE.MeshStandardMaterial({ color: '#ff2920', emissive: '#ff1008', emissiveIntensity: 1.8 }))
    eyes.position.set(0, 2, -0.31)
    this.priestMesh.add(robe, face, eyes)
    this.priestMesh.position.copy(this.zone.priestPosition)
    this.zone.group.add(this.priestMesh)
  }

  private updateImpurity(dt: number): void {
    const nearby = [...this.enemies.values()].filter(enemy =>
      enemy.zone === this.state.zone && enemy.root.position.distanceTo(this.playerPosition) < 9).length
    const rate = nearby * BETA_TUNING.impurity.nearbyPerSecond
      + (nearby > 0 ? BETA_TUNING.impurity.activeCombatPerSecond : 0)
      + (this.state.phase === 'priest' ? BETA_TUNING.impurity.priestIntensity * BETA_TUNING.impurity.nearbyPerSecond : 0)
    this.state = changeImpurity(this.state, rate * dt)
    if (nearby === 0 && this.state.phase !== 'priest') {
      this.state = changeImpurity(this.state, -BETA_TUNING.impurity.recoveryPerSecond * dt)
    }
  }

  private updateNearbyCount(): void {
    for (const [id, enemy] of this.enemies) {
      if (enemy.zone === this.state.zone && !enemy.root.visible) {
        this.state = defeatEnemy(this.state, id)
        this.enemies.delete(id)
      }
    }
    if (this.state.zone === 'village' && this.villageExplorationStarted
      && this.localEnemyCount() === 0 && this.villageWave < 5) {
      this.villageWave += 1
      this.spawnVillageWave()
    }
    const nearby = [...this.enemies.values()].filter(enemy =>
      enemy.zone === this.state.zone && enemy.root.position.distanceTo(this.playerPosition) < 9).length
    const bossNearby = this.state.phase === 'priest'
      && (this.priestMesh?.position.distanceTo(this.playerPosition) ?? Infinity) < 9
      ? 1
      : 0
    const next = nearby + bossNearby
    if (this.activeCount > 0 && next === 0) this.combatEndedAt = this.state.elapsed
    this.activeCount = next
    this.state = { ...this.state, nearbyEnemies: next }
  }

  private localEnemyCount(): number {
    return [...this.enemies.values()].filter(enemy => enemy.zone === this.state.zone).length
  }

  private updateAttackWindow(): void {
    const windows: Array<{ distance: number; value: IncomingAttackWindow }> = []
    for (const enemy of this.enemies.values()) {
      if (enemy.zone !== this.state.zone || !enemy.combat.incomingAttackWindow) continue
      windows.push({
        distance: enemy.root.position.distanceTo(this.playerPosition),
        value: { ...enemy.combat.incomingAttackWindow, attackerId: enemy.spawn.id },
      })
    }
    if (this.state.phase === 'priest' && this.priestCombat?.incomingAttackWindow) {
      windows.push({
        distance: this.priestMesh?.position.distanceTo(this.playerPosition) ?? Infinity,
        value: { ...this.priestCombat.incomingAttackWindow, attackerId: 'priest' },
      })
    }
    windows.sort((a, b) => a.distance - b.distance)
    this.attackWindowSink?.(windows[0]?.value ?? null)
  }

  private beginForcedDefeat(now: number): void {
    if (this.priestDefeatAt !== null) return
    this.state = { ...this.state, forcedDefeat: true, priestAggressive: true }
    this.priestDefeatAt = now + BETA_TUNING.priest.forcedDefeatDelaySeconds * 1000
  }

  private respawnPlayer(): void {
    const deathPosition = this.playerPosition.clone()
    const threat = this.state.phase === 'priest'
      ? this.priestMesh?.position
      : [...this.enemies.values()].find(enemy => enemy.zone === this.state.zone)?.root.position
    const away = threat ? deathPosition.clone().sub(threat) : new THREE.Vector3(1, 0, 0)
    away.y = 0
    if (away.lengthSq() < 0.01) away.set(1, 0, 0)
    away.normalize().multiplyScalar(BETA_TUNING.player.respawnOffset)
    this.state = respawn(this.state)
    const x = this.resolveAxis(deathPosition.x + away.x, deathPosition.z, true)
    const z = this.resolveAxis(deathPosition.z + away.z, x, false)
    this.playerPosition.set(x, 0, z)
    this.player.position.copy(this.playerPosition)
    this.staggerUntil = 0
    this.dodgeInvulnerableUntil = 0
    this.setMessage('Le chevalier reprend son souffle et revient au combat.')
  }

  private nearestPot(): { pot: Pot; distance: number } | null {
    let nearest: { pot: Pot; distance: number } | null = null
    for (const pot of this.pots.values()) {
      if (pot.zone !== this.state.zone) continue
      const distance = pot.root.position.distanceTo(this.playerPosition)
      if (!nearest || distance < nearest.distance) nearest = { pot, distance }
    }
    return nearest
  }

  private nearestExit(): { destination: ZoneId; source: THREE.Vector3; distance: number } | null {
    let nearest: { destination: ZoneId; source: THREE.Vector3; distance: number } | null = null
    for (const exit of this.zone.exits) {
      const distance = exit.position.distanceTo(this.playerPosition)
      if (!nearest || distance < nearest.distance) nearest = { destination: exit.destination, source: exit.position, distance }
    }
    return nearest
  }

  private zoneName(zone: ZoneId): string {
    return ({ village: 'le village', woods: 'les bois', church: 'l’église', catacombs: 'les catacombes' })[zone]
  }

  private setMessage(message: string): void {
    this.message = message
    this.messageUntil = performance.now() + 2600
  }
}

