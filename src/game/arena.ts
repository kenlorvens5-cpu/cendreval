import * as THREE from 'three'
import { ROGUE_CONFIG } from './rogue-config'

const FLOOR = new THREE.MeshStandardMaterial({ color: '#39343a', roughness: 0.96, metalness: 0.02 })
const TILE_A = new THREE.MeshStandardMaterial({ color: '#51484a', roughness: 0.94 })
const TILE_B = new THREE.MeshStandardMaterial({ color: '#443d42', roughness: 0.97 })
const STONE = new THREE.MeshStandardMaterial({ color: '#28252b', roughness: 0.96 })
const IRON = new THREE.MeshStandardMaterial({ color: '#514039', roughness: 0.82, metalness: 0.25 })
const ASH = new THREE.MeshStandardMaterial({ color: '#81746b', roughness: 0.98 })
const EMBER = new THREE.MeshStandardMaterial({ color: '#e16239', emissive: '#9b281b', emissiveIntensity: 1.2, roughness: 0.6 })
const ROOM_TONES = ['#1b171a', '#19181f', '#201713', '#201a15']

function seeded(seed: number): () => number {
  let x = seed >>> 0
  return () => {
    x = (x + 0x6d2b79f5) >>> 0
    let t = x
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildArena(scene: THREE.Scene, room: number, seed: number): THREE.Group {
  const g = new THREE.Group()
  const random = seeded(seed + room * 711)
  const w = ROGUE_CONFIG.arena.halfWidth
  const d = ROGUE_CONFIG.arena.halfDepth
  const tone = (room - 1) % ROOM_TONES.length
  scene.background = new THREE.Color(ROOM_TONES[tone])
  scene.fog = new THREE.Fog(ROOM_TONES[tone], 24, 52)

  const floor = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 1.5, 0.5, d * 2 + 1.5), FLOOR)
  floor.position.y = -0.34
  floor.receiveShadow = true
  g.add(floor)
  const tiles = new THREE.Group()
  for (let x = -w + 1; x < w; x += 2) for (let z = -d + 1; z < d; z += 2) {
    const tile = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.045, 1.92), ((Math.floor(x / 2) + Math.floor(z / 2)) & 1) ? TILE_A : TILE_B)
    tile.position.set(x, -0.06, z)
    tile.receiveShadow = true
    tiles.add(tile)
    if (random() > 0.91) {
      const crack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.025, 0.06), STONE)
      crack.position.set(x + (random() - 0.5) * 1.2, -0.025, z + (random() - 0.5) * 1.2)
      crack.rotation.y = random() * Math.PI
      tiles.add(crack)
    }
  }
  g.add(tiles)

  // A low stone boundary keeps the fight readable without enclosing the camera.
  for (let side = 0; side < 4; side += 1) {
    const horizontal = side < 2
    const span = horizontal ? w * 2 : d * 2
    const wall = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? span : 0.7, 1.6, horizontal ? 0.7 : span), STONE)
    wall.position.set(horizontal ? 0 : (side === 2 ? -w : w), 0.48, horizontal ? (side === 0 ? -d : d) : 0)
    wall.castShadow = true
    wall.receiveShadow = true
    g.add(wall)
  }

  // Broken pillars, reliquary stones and soot lamps give each room a distinct silhouette.
  for (const [x, z] of [[-w + 1.4, -d + 1.1], [w - 1.4, -d + 1.1], [-w + 1.4, d - 1.1], [w - 1.4, d - 1.1]] as const) {
    const height = 2.3 + random() * 1.8
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.62, height, 7), ASH)
    pillar.position.set(x, height / 2, z)
    pillar.castShadow = true
    pillar.receiveShadow = true
    g.add(pillar)
    const capital = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 1.15), STONE)
    capital.position.set(x, height, z)
    capital.castShadow = true
    g.add(capital)
    const lamp = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), EMBER)
    lamp.position.set(x, height + 0.35, z)
    lamp.scale.y = 1.5
    g.add(lamp)
  }

  const altar = new THREE.Group()
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.28, 0.65, 8), STONE)
  plinth.position.y = 0.24
  plinth.castShadow = true
  altar.add(plinth)
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 1.1), IRON)
  slab.position.y = 0.68
  altar.add(slab)
  const ember = new THREE.Mesh(new THREE.OctahedronGeometry(0.23, 0), EMBER)
  ember.position.y = 1.05
  ember.scale.y = 1.8
  altar.add(ember)
  altar.position.set(0, 0, -0.6)
  g.add(altar)

  // The final chamber receives a larger, original bell-frame silhouette.
  if (room === ROGUE_CONFIG.rooms) {
    const frame = new THREE.Group()
    for (const x of [-2.8, 2.8]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 6.2, 8), IRON)
      post.position.set(x, 3.1, -5.1)
      post.castShadow = true
      frame.add(post)
    }
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.34, 0.48), IRON)
    crossbar.position.set(0, 6.05, -5.1)
    frame.add(crossbar)
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.9, 1.25, 9, 1, true), IRON)
    bell.position.set(0, 5.15, -5.1)
    bell.castShadow = true
    frame.add(bell)
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), EMBER)
    clapper.position.set(0, 4.38, -5.1)
    frame.add(clapper)
    g.add(frame)
  }

  // Small loose fragments are deliberately low and non-emissive to keep combat silhouettes clear.
  for (let i = 0; i < 16; i += 1) {
    const x = (random() * 2 - 1) * (w - 2)
    const z = (random() * 2 - 1) * (d - 2)
    if (Math.abs(x) < 3 && Math.abs(z) < 3) continue
    const rubble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18 + random() * 0.22, 0), i % 3 ? STONE : ASH)
    rubble.position.set(x, 0.02, z)
    rubble.rotation.set(random(), random(), random())
    rubble.scale.y = 0.55
    rubble.castShadow = true
    g.add(rubble)
  }

  g.traverse(obj => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh) {
      mesh.castShadow ||= false
      mesh.receiveShadow ||= false
    }
  })
  scene.add(g)
  return g
}

export function createArenaLighting(scene: THREE.Scene): void {
  scene.add(new THREE.HemisphereLight('#d5b5a1', '#1a1518', 1.25))
  const key = new THREE.DirectionalLight('#f1d4b6', 2.2)
  key.position.set(-7, 14, 6)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.camera.left = -16
  key.shadow.camera.right = 16
  key.shadow.camera.top = 16
  key.shadow.camera.bottom = -16
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.035
  scene.add(key, key.target)
  const fill = new THREE.PointLight('#9a3f34', 0.55, 28, 2)
  fill.position.set(0, 5, -2)
  scene.add(fill)
}

