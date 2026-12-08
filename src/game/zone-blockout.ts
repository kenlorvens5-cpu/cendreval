import * as THREE from 'three'
import type { ZoneId } from './rules'
import { ZONE_CATALOG, ZONE_LINKS } from './zone-catalog'
import { buildVillageBlockout, VILLAGE_BOUNDS, type Blocker } from './village'
import { getSurfaceMaps } from './surface-textures'

export type BlockoutBounds = { minX: number; maxX: number; minZ: number; maxZ: number }
export type PlaceholderEnemyKind = 'beast' | 'child-creature'
export type PlaceholderEnemySpawn = { id: string; kind: PlaceholderEnemyKind; wave: number; position: THREE.Vector3 }
export type PlaceholderPotSpawn = { id: string; position: THREE.Vector3 }
export type ZoneExit = { destination: ZoneId; position: THREE.Vector3 }

export type ZoneBlockout = {
  id: ZoneId
  group: THREE.Group
  bounds: BlockoutBounds
  blockers: Blocker[]
  entry: THREE.Vector3
  exits: ZoneExit[]
  enemies: PlaceholderEnemySpawn[]
  pots: PlaceholderPotSpawn[]
  priestPosition?: THREE.Vector3
}

type Point = readonly [number, number, number]

const ROUTE_LINKS = ZONE_LINKS as readonly { from: ZoneId; to: ZoneId }[]
const AREAS: Record<ZoneId, { bounds: BlockoutBounds; entry: Point; exitPoints: Partial<Record<ZoneId, Point>> }> = {
  village: {
    bounds: VILLAGE_BOUNDS,
    entry: [0, 0, 3.7],
    exitPoints: { woods: [0, 0, -12.5] },
  },
  woods: {
    bounds: { minX: -14, maxX: 14, minZ: -21, maxZ: 21 },
    entry: [0, 0, 18],
    exitPoints: { village: [0, 0, 19], church: [0, 0, -19] },
  },
  church: {
    bounds: { minX: -12, maxX: 12, minZ: -15, maxZ: 15 },
    entry: [0, 0, 12.8],
    exitPoints: { woods: [0, 0, 13.5], catacombs: [0, 0, -13.5] },
  },
  catacombs: {
    bounds: { minX: -11, maxX: 11, minZ: -18, maxZ: 18 },
    entry: [0, 0, 16],
    exitPoints: { church: [0, 0, 16.5] },
  },
}

const point = (value: Point): THREE.Vector3 => new THREE.Vector3(...value)

function material(color: string, options: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.96, ...options })
}

function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, at: Point): THREE.Mesh {
  const object = new THREE.Mesh(geometry, mat)
  object.position.set(...at)
  object.castShadow = true
  object.receiveShadow = true
  return object
}

function addGround(group: THREE.Group, width: number, depth: number, mat: THREE.Material): void {
  group.add(mesh(new THREE.BoxGeometry(width, 0.3, depth), mat, [0, -0.18, 0]))
}

function addPortal(group: THREE.Group, at: Point): void {
  const marker = new THREE.Group()
  const stone = material('#c5bba9', getSurfaceMaps('slate', 1, 1))
  const outerArch = new THREE.Shape()
  outerArch.moveTo(-1.25, 0)
  outerArch.lineTo(-1.25, 1.72)
  outerArch.quadraticCurveTo(-1.25, 2.62, 0, 3.2)
  outerArch.quadraticCurveTo(1.25, 2.62, 1.25, 1.72)
  outerArch.lineTo(1.25, 0)
  outerArch.closePath()

  const opening = new THREE.Path()
  opening.moveTo(-0.86, 0.02)
  opening.lineTo(-0.86, 1.68)
  opening.quadraticCurveTo(-0.86, 2.3, 0, 2.82)
  opening.quadraticCurveTo(0.86, 2.3, 0.86, 1.68)
  opening.lineTo(0.86, 0.02)
  opening.closePath()
  outerArch.holes.push(opening)

  const frame = mesh(
    new THREE.ExtrudeGeometry(outerArch, { depth: 0.5, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.035, bevelThickness: 0.035, curveSegments: 8 }),
    stone,
    [0, 0, -0.25],
  )
  const darkOpening = new THREE.Shape()
  darkOpening.moveTo(-0.84, 0.02)
  darkOpening.lineTo(-0.84, 1.68)
  darkOpening.quadraticCurveTo(-0.84, 2.3, 0, 2.8)
  darkOpening.quadraticCurveTo(0.84, 2.3, 0.84, 1.68)
  darkOpening.lineTo(0.84, 0.02)
  darkOpening.closePath()
  const interior = new THREE.Mesh(
    new THREE.ShapeGeometry(darkOpening, 8),
    new THREE.MeshBasicMaterial({ color: '#141312', side: THREE.DoubleSide }),
  )
  interior.position.z = -0.245
  const keystone = mesh(new THREE.BoxGeometry(0.24, 0.38, 0.56), material('#625b50'), [0, 3.04, 0])
  marker.add(frame, interior, keystone)
  marker.position.set(...at)
  group.add(marker)
}

function addPillar(group: THREE.Group, x: number, z: number, blockers: Blocker[], height = 4): void {
  const pillar = mesh(new THREE.CylinderGeometry(0.42, 0.52, height, 8), material('#c4baaa', getSurfaceMaps('stone', 2, 2)), [x, height / 2, z])
  group.add(pillar)
  blockers.push({ minX: x - 0.62, maxX: x + 0.62, minZ: z - 0.62, maxZ: z + 0.62 })
}

/** Low-poly wall lanterns add warm landmarks without lighting passes or gameplay blockers. */
function addWallLanterns(group: THREE.Group, wallX: number, zPositions: number[]): void {
  const count = zPositions.length * 2
  const iron = material('#332a23', { metalness: 0.42, roughness: 0.82, ...getSurfaceMaps('iron', 1, 1) })
  const glass = new THREE.MeshStandardMaterial({
    color: '#8f4d22', emissive: '#d56a28', emissiveIntensity: 0.62, roughness: 0.5,
  })
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.58, 0.34), iron, count)
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(0.25, 0.2, 5), iron, count)
  const bracket = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.055, 0.42, 5), iron, count)
  const flame = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.36, 0.12), glass, count)
  const transform = new THREE.Object3D()
  let index = 0
  for (const side of [-1, 1]) for (const z of zPositions) {
    const x = side * wallX
    transform.position.set(x, 2.55, z)
    transform.rotation.set(0, 0, 0)
    transform.updateMatrix()
    body.setMatrixAt(index, transform.matrix)
    transform.position.set(x, 2.94, z)
    transform.rotation.set(0, 0, Math.PI)
    transform.updateMatrix()
    crown.setMatrixAt(index, transform.matrix)
    transform.position.set(x - side * 0.3, 2.55, z)
    transform.rotation.set(0, 0, Math.PI / 2)
    transform.updateMatrix()
    bracket.setMatrixAt(index, transform.matrix)
    transform.position.set(x, 2.55, z + 0.055)
    transform.rotation.set(0, 0, 0)
    transform.updateMatrix()
    flame.setMatrixAt(index, transform.matrix)
    index += 1
  }
  for (const part of [body, crown, bracket, flame]) {
    part.instanceMatrix.needsUpdate = true
    part.castShadow = true
    part.receiveShadow = true
  }
  body.name = 'wall-lantern-iron-cages'
  crown.name = 'wall-lantern-caps'
  bracket.name = 'wall-lantern-brackets'
  flame.name = 'wall-lantern-amber-glass'
  group.add(body, crown, bracket, flame)
}

function addDragonRemains(group: THREE.Group): void {
  const boneSurface = getSurfaceMaps('bone', 2, 2)
  const bone = material('#fff2da', boneSurface)
  const skullBone = material('#fff1d6', boneSurface)
  const socket = new THREE.MeshStandardMaterial({ color: '#100f0e', roughness: 1 })
  const skeleton = new THREE.Group()
  skeleton.name = 'woods-dragon-remains-environment-only'
  skeleton.position.set(-7.6, 0, -10.2)

  const ribCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-3.15, 0.08, 0),
    new THREE.Vector3(-3.0, 1.05, 0),
    new THREE.Vector3(-2.25, 1.9, 0),
    new THREE.Vector3(-1.25, 2.35, 0),
    new THREE.Vector3(0, 2.55, 0),
    new THREE.Vector3(1.25, 2.35, 0),
    new THREE.Vector3(2.25, 1.9, 0),
    new THREE.Vector3(3.0, 1.05, 0),
    new THREE.Vector3(3.15, 0.08, 0),
  ])
  const ribs = new THREE.InstancedMesh(new THREE.TubeGeometry(ribCurve, 28, 0.16, 6, false), bone, 9)
  const spine = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.31, 1), skullBone, 10)
  const vertebra = new THREE.Object3D()
  for (let index = 0; index < 9; index += 1) {
    vertebra.position.set(0, 0, -4.2 + index * 0.93)
    vertebra.scale.set(1, 1 + (index % 3) * 0.05, 1)
    vertebra.updateMatrix()
    ribs.setMatrixAt(index, vertebra.matrix)
    ribs.setColorAt(index, new THREE.Color(index % 3 === 0 ? '#d1c4b0' : '#e0d3be'))
  }
  for (let index = 0; index < 10; index += 1) {
    vertebra.position.set(0, 1.5 + (index % 2) * 0.06, -4.55 + index * 0.91)
    vertebra.scale.set(1.1, 0.8, 1.2)
    vertebra.updateMatrix()
    spine.setMatrixAt(index, vertebra.matrix)
  }
  ribs.instanceMatrix.needsUpdate = true
  spine.instanceMatrix.needsUpdate = true
  if (ribs.instanceColor) ribs.instanceColor.needsUpdate = true
  ribs.castShadow = true
  ribs.receiveShadow = true
  spine.castShadow = true
  spine.receiveShadow = true
  ribs.name = 'woods-dragon-ribs-instanced'
  spine.name = 'woods-dragon-spine-instanced'
  skeleton.add(ribs, spine)

  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), skullBone)
  skull.position.set(0, 1.5, 5.1)
  skull.scale.set(1.18, 0.92, 1.28)
  skull.rotation.z = -0.16
  skull.castShadow = true
  skull.receiveShadow = true
  skull.name = 'woods-dragon-skull'
  skeleton.add(skull)

  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.2, 1.25), bone)
  jaw.position.set(0.35, 0.82, 5.2)
  jaw.rotation.z = -0.12
  jaw.castShadow = true
  skeleton.add(jaw)

  const tooth = new THREE.ConeGeometry(0.08, 0.24, 5)
  for (const side of [-1, 1]) {
    const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(0.27, 8, 6), socket)
    eyeSocket.position.set(0.76, 1.57, 5.1 + side * 0.42)
    eyeSocket.scale.set(0.48, 0.78, 1)
    skeleton.add(eyeSocket)

    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.25, 6), bone)
    horn.position.set(-0.25, 2.28, 5.1 + side * 0.68)
    horn.rotation.z = -0.4
    horn.rotation.x = side * 0.35
    horn.castShadow = true
    skeleton.add(horn)

    const fang = new THREE.Mesh(tooth, bone)
    fang.position.set(0.78, 1.08, 5.1 + side * 0.2)
    fang.rotation.z = Math.PI
    skeleton.add(fang)
  }

  group.add(skeleton)
}

function buildWoods(group: THREE.Group, blockers: Blocker[]): void {
  addGround(group, 28, 42, material('#776f61', getSurfaceMaps('forest', 8, 12)))
  group.add(mesh(new THREE.BoxGeometry(4.2, 0.035, 39), material('#a39781', getSurfaceMaps('path', 2, 18)), [0, 0.012, 0]))
  const trees: Point[] = [
    [-11, 0, -16], [-8, 0, -11], [-12, 0, -5], [-9, 0, 3], [-12, 0, 12],
    [10, 0, -17], [12, 0, -9], [9, 0, -2], [12, 0, 7], [9, 0, 15],
    [-5, 0, -17], [5, 0, -12], [-6, 0, 11], [5, 0, 16],
    [-13, 0, -10], [-13, 0, 0], [-11, 0, 7], [-9, 0, 17],
    [13, 0, -14], [13, 0, -3], [11, 0, 4], [13, 0, 12],
    [-7, 0, -3], [7, 0, -5], [-4.5, 0, 7], [4.5, 0, 10],
  ]
  const bark = material('#f3dfc3', getSurfaceMaps('bark', 2, 1))
  const canopy = material('#e2dfc7', getSurfaceMaps('canopy', 3, 2))
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.32, 3.1, 6), bark, trees.length)
  const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(1.2, 2.8, 6), canopy, trees.length)
  const roots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.72, 0.5, 6), bark, trees.length)
  const transform = new THREE.Object3D()
  trees.forEach(([x, , z], index) => {
    const scale = 0.9 + Math.abs(x) / 40
    transform.position.set(x, 1.55 * scale, z)
    transform.rotation.set(0, (index % 3) * 0.22, 0)
    transform.scale.setScalar(scale)
    transform.updateMatrix()
    trunks.setMatrixAt(index, transform.matrix)

    transform.position.set(x, 4 * scale, z)
    transform.rotation.set(0, (index % 2) * 0.28, 0)
    transform.updateMatrix()
    crowns.setMatrixAt(index, transform.matrix)

    transform.position.set(x, 0.25 * scale, z)
    transform.rotation.set(0, index * 0.17, 0)
    transform.updateMatrix()
    roots.setMatrixAt(index, transform.matrix)

    blockers.push({ minX: x - 0.48 * scale, maxX: x + 0.48 * scale, minZ: z - 0.48 * scale, maxZ: z + 0.48 * scale })
  })
  // A colossal dragon carcass is an environmental landmark, not a combat encounter.
  addDragonRemains(group)
  trunks.instanceMatrix.needsUpdate = true
  crowns.instanceMatrix.needsUpdate = true
  roots.instanceMatrix.needsUpdate = true
  trunks.castShadow = true
  trunks.receiveShadow = true
  crowns.castShadow = true
  crowns.receiveShadow = true
  roots.castShadow = true
  roots.receiveShadow = true
  trunks.name = 'woods-instanced-trunks'
  crowns.name = 'woods-instanced-canopy'
  roots.name = 'woods-instanced-root-flare'
  group.add(trunks, crowns, roots)

  // Dense edge undergrowth gives the trail depth while leaving its combat lane open.
  const brushSites: Point[] = [
    [-7, 0, -19], [-5, 0, -15], [-10, 0, -13], [-6, 0, -8], [-11, 0, -3], [-5, 0, 1],
    [-8, 0, 5], [-5.5, 0, 9], [-10, 0, 13], [-6, 0, 18],
    [7, 0, -19], [5, 0, -16], [10, 0, -12], [6, 0, -8], [11, 0, -4], [5, 0, 0],
    [8, 0, 4], [5.5, 0, 8], [10, 0, 12], [6, 0, 18],
  ]
  const thornMaterial = material('#dac7aa', getSurfaceMaps('bark', 2, 1))
  const thorns = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.035, 0.075, 1.15, 5),
    thornMaterial,
    brushSites.length * 5,
  )
  const thornTransform = new THREE.Object3D()
  let thornIndex = 0
  brushSites.forEach(([x, , z], siteIndex) => {
    for (let branch = 0; branch < 5; branch += 1) {
      const angle = branch * 2.4 + siteIndex * 0.73
      const lean = 0.28 + (branch % 3) * 0.18
      thornTransform.position.set(x + Math.cos(angle) * 0.18, 0.46 + (branch % 2) * 0.08, z + Math.sin(angle) * 0.18)
      thornTransform.rotation.set(Math.sin(angle) * lean, angle, Math.cos(angle) * lean)
      thornTransform.scale.set(0.82 + (siteIndex % 3) * 0.12, 0.75 + (branch % 3) * 0.18, 0.82 + (branch % 2) * 0.12)
      thornTransform.updateMatrix()
      thorns.setMatrixAt(thornIndex, thornTransform.matrix)
      thorns.setColorAt(thornIndex, new THREE.Color(branch % 2 === 0 ? '#d4c2a5' : '#b2a38d'))
      thornIndex += 1
    }
  })
  thorns.instanceMatrix.needsUpdate = true
  if (thorns.instanceColor) thorns.instanceColor.needsUpdate = true
  thorns.castShadow = true
  thorns.receiveShadow = true
  thorns.name = 'woods-instanced-dead-thorn-understory'
  group.add(thorns)

  const rockSites: Point[] = [
    [-5.8, 0, -18], [-9.2, 0, -15], [-4.4, 0, -12], [-12.2, 0, -8], [-6.2, 0, -5], [-10.5, 0, -1],
    [-4.7, 0, 3], [-8.2, 0, 8], [-11.5, 0, 11], [-5.2, 0, 15], [-8.4, 0, 19],
    [5.8, 0, -18], [9.2, 0, -15], [4.4, 0, -12], [12.2, 0, -8], [6.2, 0, -5], [10.5, 0, -1],
    [4.7, 0, 3], [8.2, 0, 8], [11.5, 0, 11], [5.2, 0, 15], [8.4, 0, 19],
  ]
  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.52, 0),
    material('#f0e5d2', getSurfaceMaps('stone', 1, 1)),
    rockSites.length,
  )
  rockSites.forEach(([x, , z], index) => {
    transform.position.set(x, 0.15 + (index % 3) * 0.035, z)
    transform.rotation.set(index * 0.37, index * 0.71, index * 0.23)
    transform.scale.set(0.75 + (index % 4) * 0.12, 0.4 + (index % 3) * 0.16, 0.65 + (index % 2) * 0.2)
    transform.updateMatrix()
    rocks.setMatrixAt(index, transform.matrix)
    rocks.setColorAt(index, new THREE.Color(index % 3 === 0 ? '#d5cbb9' : '#b6ad9e'))
  })
  rocks.instanceMatrix.needsUpdate = true
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true
  rocks.castShadow = true
  rocks.receiveShadow = true
  rocks.name = 'woods-instanced-scree-rocks'
  group.add(rocks)

  const fallenLogSites: ReadonlyArray<readonly [number, number, number]> = [
    [-9.5, -16, -0.42], [-5.4, -12.4, 0.8], [-11, -7, -0.3], [-6.2, -3.1, 0.35],
    [9.7, -14.3, 0.54], [6, -9.8, -0.65], [10.4, 2.8, 0.28], [6.1, 13.4, -0.5],
  ]
  const fallenLogs = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.2, 0.28, 3.2, 7),
    bark,
    fallenLogSites.length,
  )
  fallenLogSites.forEach(([x, z, yaw], index) => {
    transform.position.set(x, 0.27, z)
    transform.rotation.set(Math.PI / 2 + (index % 2) * 0.12, yaw, index % 3 === 0 ? 0.12 : -0.08)
    transform.scale.set(0.8 + (index % 3) * 0.16, 0.7 + (index % 2) * 0.2, 0.8 + (index % 2) * 0.14)
    transform.updateMatrix()
    fallenLogs.setMatrixAt(index, transform.matrix)
    fallenLogs.setColorAt(index, new THREE.Color(index % 2 === 0 ? '#d4bea1' : '#b9a58c'))
  })
  fallenLogs.instanceMatrix.needsUpdate = true
  if (fallenLogs.instanceColor) fallenLogs.instanceColor.needsUpdate = true
  fallenLogs.castShadow = true
  fallenLogs.receiveShadow = true
  fallenLogs.name = 'woods-instanced-fallen-trunks'
  group.add(fallenLogs)

  // Blood tracks carry the already-confirmed route deeper into the dark wood.
  for (const [x, z] of [[-0.4, 8], [0.25, 2], [0.1, -5], [-0.2, -12]] as const) {
    const stain = mesh(new THREE.CircleGeometry(0.27, 8), material('#4e2421'), [x, 0.028, z])
    stain.rotation.x = -Math.PI / 2
    group.add(stain)
  }
}

function buildChurch(group: THREE.Group, blockers: Blocker[]): void {
  const stone = material('#e7ddce', getSurfaceMaps('stone', 4, 2))
  addGround(group, 24, 30, material('#ddd0ba', getSurfaceMaps('slate', 5, 6)))
  // Low side walls leave the nave legible while keeping the doorway traversable.
  for (const x of [-10.5, 10.5]) {
    group.add(mesh(new THREE.BoxGeometry(1, 4.3, 28), stone, [x, 2.1, 0]))
    blockers.push({ minX: x - 0.6, maxX: x + 0.6, minZ: -14, maxZ: 14 })
  }
  for (const z of [-13.5, 13.5]) {
    group.add(mesh(new THREE.BoxGeometry(8, 4.3, 1), stone, [-6, 2.1, z]))
    group.add(mesh(new THREE.BoxGeometry(8, 4.3, 1), stone, [6, 2.1, z]))
    group.add(mesh(new THREE.BoxGeometry(4, 1.7, 1), stone, [0, 3.45, z]))
    blockers.push({ minX: -10.5, maxX: -2, minZ: z - 0.55, maxZ: z + 0.55 })
    blockers.push({ minX: 2, maxX: 10.5, minZ: z - 0.55, maxZ: z + 0.55 })
  }
  for (const x of [-7, 7]) for (const z of [-7, 2, 9]) addPillar(group, x, z, blockers, 4.2)
  const altar = mesh(new THREE.BoxGeometry(3.2, 0.9, 1.25), material('#625b50'), [0, 0.45, -8.7])
  group.add(altar)
  blockers.push({ minX: -1.9, maxX: 1.9, minZ: -9.5, maxZ: -7.9 })
  addWallLanterns(group, 9.95, [-10.5, -3.5, 3.5, 10.5])
  // A dark floor marking points to the underground passage; its shape is only a placeholder.
  const opening = mesh(new THREE.CircleGeometry(2.2, 20), material('#171615'), [0, 0.01, -12.4])
  opening.rotation.x = -Math.PI / 2
  group.add(opening)
  for (const z of [8, 1, -5]) {
    const stain = mesh(new THREE.CircleGeometry(0.25, 8), material('#4e2421'), [0.6, 0.03, z])
    stain.rotation.x = -Math.PI / 2
    group.add(stain)
  }
}

function buildCatacombs(group: THREE.Group, blockers: Blocker[]): void {
  const stone = material('#e0d8cd', getSurfaceMaps('stone', 4, 2))
  addGround(group, 22, 36, material('#d8cebf', getSurfaceMaps('slate', 5, 7)))
  for (const x of [-9.5, 9.5]) {
    group.add(mesh(new THREE.BoxGeometry(1, 4, 34), stone, [x, 2, 0]))
    blockers.push({ minX: x - 0.55, maxX: x + 0.55, minZ: -17, maxZ: 17 })
  }
  for (const z of [-17, 17]) {
    if (z > 0) {
      group.add(mesh(new THREE.BoxGeometry(7.5, 4, 1), stone, [-5.25, 2, z]))
      group.add(mesh(new THREE.BoxGeometry(7.5, 4, 1), stone, [5.25, 2, z]))
      group.add(mesh(new THREE.BoxGeometry(3, 1.5, 1), stone, [0, 3.25, z]))
      blockers.push({ minX: -9.5, maxX: -2, minZ: z - 0.5, maxZ: z + 0.5 }, { minX: 2, maxX: 9.5, minZ: z - 0.5, maxZ: z + 0.5 })
    } else {
      group.add(mesh(new THREE.BoxGeometry(18, 4, 1), stone, [0, 2, z]))
      blockers.push({ minX: -9.5, maxX: 9.5, minZ: z - 0.5, maxZ: z + 0.5 })
    }
  }
  for (const x of [-6.5, 6.5]) for (const z of [-11, -1, 9]) addPillar(group, x, z, blockers, 3.5)
  // Shallow, repeated burial niches add depth to the side walls without narrowing the route.
  const niches = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 1.2, 2.25), material('#171719'), 6)
  const nicheLedges = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.12, 2.5), material('#514c45'), 6)
  const nicheTransform = new THREE.Object3D()
  let nicheIndex = 0
  for (const side of [-1, 1]) for (const z of [-10, 0, 10]) {
    nicheTransform.position.set(side * 8.88, 1.9, z)
    nicheTransform.rotation.set(0, 0, 0)
    nicheTransform.scale.set(1, 1, 1)
    nicheTransform.updateMatrix()
    niches.setMatrixAt(nicheIndex, nicheTransform.matrix)
    nicheTransform.position.y = 2.58
    nicheTransform.updateMatrix()
    nicheLedges.setMatrixAt(nicheIndex, nicheTransform.matrix)
    nicheIndex += 1
  }
  niches.instanceMatrix.needsUpdate = true
  nicheLedges.instanceMatrix.needsUpdate = true
  niches.name = 'catacombs-instanced-wall-niches'
  nicheLedges.name = 'catacombs-instanced-niche-edges'
  group.add(niches, nicheLedges)
  // Repeated low relief forms suggest old markings without committing to any final iconography.
  const symbols = material('#746d61')
  for (const z of [-9, -4, 1, 6]) {
    const ring = mesh(new THREE.TorusGeometry(0.42, 0.035, 5, 16), symbols, [0, 1.8, z])
    ring.rotation.x = Math.PI / 2
    group.add(ring)
    const line = mesh(new THREE.BoxGeometry(0.08, 0.06, 0.8), symbols, [0, 1.8, z])
    group.add(line)
  }
  addWallLanterns(group, 8.95, [-14, -5, 5, 14])
  const bloodPool = mesh(new THREE.CircleGeometry(3.2, 22), material('#401c1b'), [0, 0.02, -12.8])
  bloodPool.rotation.x = -Math.PI / 2
  group.add(bloodPool)
}

function addExitPortals(group: THREE.Group, zone: ZoneId): void {
  for (const [destination, at] of Object.entries(AREAS[zone].exitPoints) as [ZoneId, Point][]) {
    // Only catalogued adjacent routes receive a physical threshold.
    const linked = ROUTE_LINKS.some(link => (link.from === zone && link.to === destination) || (link.to === zone && link.from === destination))
    if (linked && zone !== 'village') addPortal(group, at)
  }
}

function enemySpawns(zone: ZoneId): PlaceholderEnemySpawn[] {
  const villageWaves: Point[][] = [
    // Première vague dans la rue latérale qui rejoint la place.
    [[5.5, 0, 0], [7.4, 0, 0], [9.3, 0, 0], [11.2, 0, 0]],
    // Rue principale qui mène aux bois.
    [[-1, 0, -4.2], [1, 0, -4.2], [-1, 0, -6.4], [1, 0, -6.4]],
    // Place du village.
    [[-2.8, 0, -1.5], [2.8, 0, -1.5], [-2.8, 0, 1.5], [2.8, 0, 1.5]],
    // Passage entre la place et les maisons de l’ouest.
    [[-5.5, 0, -3.3], [-6.1, 0, -0.6], [-6.2, 0, 2.2], [-5.6, 0, 5]],
    // Passage entre la place et les maisons de l’est.
    [[6.1, 0, -6.2], [6.1, 0, -3.2], [6, 0, 3.2], [6, 0, 6.2]],
    // Dernier groupe dans la partie sud du village; cinq bêtes complètent le total de 25.
    [[-4, 0, 10.2], [-2, 0, 10.8], [0, 0, 10], [2, 0, 10.8], [4, 0, 10.2]],
  ]
  const values: Record<ZoneId, Array<{ id: string; kind: PlaceholderEnemyKind; wave: number; at: Point }>> = {
    village: villageWaves.flatMap((wave, waveIndex) => wave.map((at, memberIndex) => ({
      id: `infected-animal-village-${waveIndex * 4 + memberIndex + 1}`,
      kind: 'beast' as const,
      wave: waveIndex,
      at,
    }))),
    woods: [
      { id: 'infected-animal-woods-1', kind: 'beast', wave: 0, at: [-3.6, 0, 5] },
      { id: 'infected-animal-woods-2', kind: 'beast', wave: 0, at: [5, 0, -7] },
    ],
    church: [{ id: 'infected-animal-church-1', kind: 'beast', wave: 0, at: [4.2, 0, -5.7] }],
    catacombs: [
      { id: 'child-creature-1', kind: 'child-creature', wave: 0, at: [-3.6, 0, -3.4] },
      { id: 'child-creature-2', kind: 'child-creature', wave: 0, at: [3.4, 0, -7.2] },
    ],
  }
  return values[zone].map(item => ({ id: item.id, kind: item.kind, wave: item.wave, position: point(item.at) }))
}

function potSpawns(zone: ZoneId): PlaceholderPotSpawn[] {
  const values: Record<ZoneId, Point[]> = {
    village: [[-5.2, 0, 3.4]],
    woods: [[-6.3, 0, 1.2], [6.8, 0, 12]],
    church: [[-4.4, 0, -1.5]],
    catacombs: [[6, 0, 5.8]],
  }
  return values[zone].map((at, index) => ({ id: `${zone}-pot-${index + 1}`, position: point(at) }))
}

/**
 * Construct a scene-only prototype for one named place. Thresholds are spatial and reversible;
 * the unresolved village-exploration quest gate is intentionally not replaced with a guessed rule.
 */
export function buildZoneBlockout(zone: ZoneId): ZoneBlockout {
  if (!Object.hasOwn(ZONE_CATALOG, zone)) throw new Error(`Unknown Cendreval zone: ${String(zone)}`)
  const group = new THREE.Group()
  group.name = `zone-${zone}`
  const blockers: Blocker[] = []

  if (zone === 'village') {
    const village = buildVillageBlockout()
    group.add(village.group)
    blockers.push(...village.blockers)
  } else if (zone === 'woods') buildWoods(group, blockers)
  else if (zone === 'church') buildChurch(group, blockers)
  else buildCatacombs(group, blockers)

  addExitPortals(group, zone)

  const exits = Object.entries(AREAS[zone].exitPoints)
    .filter(([destination]) => ROUTE_LINKS.some(link => (link.from === zone && link.to === destination) || (link.to === zone && link.from === destination)))
    .map(([destination, at]) => ({ destination: destination as ZoneId, position: point(at) }))

  return {
    id: zone,
    group,
    bounds: { ...AREAS[zone].bounds },
    blockers,
    entry: point(AREAS[zone].entry),
    exits,
    enemies: enemySpawns(zone),
    pots: potSpawns(zone),
    priestPosition: zone === 'catacombs' ? new THREE.Vector3(0, 0, -12.6) : undefined,
  }
}
