import * as THREE from 'three'

type Particle = { life: number; max: number; pos: THREE.Vector3; vel: THREE.Vector3; size: number; color: THREE.Color; gravity: number }
type Slash = { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial; age: number; life: number }
type Afterimage = { mesh: THREE.Group; material: THREE.MeshBasicMaterial; age: number; life: number }

const MAX = 400
const SLASH_LIFE = 0.2
const AFTERIMAGE_LIFE = 0.24

function createSlashGeometry(): THREE.BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  const segments = 22
  const inner = 0.44
  const outer = 1.12
  const start = -1.18
  const end = 1.18
  for (let i = 0; i <= segments; i += 1) {
    const angle = start + (end - start) * i / segments
    const x = Math.sin(angle)
    const z = -Math.cos(angle)
    positions.push(x * inner, 0, z * inner, x * outer, 0, z * outer)
    if (i < segments) {
      const base = i * 2
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * Pooled particle bursts on one InstancedMesh (a single draw call for every effect).
 * Use `burst()` for pickups/hits and `puff()` for dust.
 */
export class Effects {
  readonly root = new THREE.Group()
  readonly mesh: THREE.InstancedMesh
  private particles: Particle[] = []
  private readonly dummy = new THREE.Object3D()
  private readonly slashGeometry = createSlashGeometry()
  private readonly slashes: Slash[] = []
  private readonly afterimages: Afterimage[] = []

  constructor() {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.12, 0), mat, MAX)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.setColorAt(0, new THREE.Color())
    this.root.add(this.mesh)
  }

  burst(at: THREE.Vector3, color: THREE.ColorRepresentation, count = 24, speed = 6): void {
    const c = new THREE.Color(color)
    for (let i = 0; i < count; i += 1) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.1, Math.random() - 0.5).normalize()
      this.spawn({ life: 0, max: 0.5 + Math.random() * 0.4, pos: at.clone(), vel: dir.multiplyScalar(speed * (0.4 + Math.random() * 0.6)), size: 0.8 + Math.random() * 0.8, color: c, gravity: -12 })
    }
  }

  /** A restrained, low ash puff suitable for a physical dodge on mobile. */
  puff(at: THREE.Vector3, strength = 1, color: THREE.ColorRepresentation = '#82786b'): void {
    const c = new THREE.Color(color)
    const n = Math.round(8 + strength * 6)
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2
      const vel = new THREE.Vector3(Math.cos(a), 0.16 + Math.random() * 0.18, Math.sin(a)).multiplyScalar(0.8 + strength * 1.2)
      this.spawn({ life: 0, max: 0.32 + Math.random() * 0.16, pos: at.clone(), vel, size: 0.9 + Math.random() * 0.7, color: c, gravity: -0.9 })
    }
  }

  /** A brief amber sweep in front of the blessed blade; geometry is shared across swings. */
  slash(at: THREE.Vector3, facing: number): void {
    if (this.slashes.length >= 4) this.removeSlash(0)
    const material = new THREE.MeshBasicMaterial({
      color: '#e7a45c',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
    const arc = new THREE.Mesh(this.slashGeometry, material)
    arc.position.set(at.x, at.y + 0.82, at.z)
    arc.rotation.y = facing
    arc.scale.setScalar(0.72)
    arc.renderOrder = 3
    this.root.add(arc)
    this.slashes.push({ mesh: arc, material, age: 0, life: SLASH_LIFE })
  }

  /** A single dark snapshot of the knight trails a dodge; source geometry remains shared. */
  afterimage(source: THREE.Object3D, direction: THREE.Vector3): void {
    if (this.afterimages.length >= 3) this.removeAfterimage(0)
    const material = new THREE.MeshBasicMaterial({
      color: '#342d28',
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
    const ghost = source.clone(true) as THREE.Group
    ghost.position.copy(source.position).addScaledVector(direction, -0.22)
    ghost.position.y += 0.025
    ghost.traverse(object => {
      const candidate = object as THREE.Mesh
      if (candidate.isMesh) {
        candidate.material = material
        candidate.castShadow = false
        candidate.receiveShadow = false
      } else if ((object as THREE.Light).isLight) {
        object.visible = false
      }
    })
    ghost.renderOrder = 2
    this.root.add(ghost)
    this.afterimages.push({ mesh: ghost, material, age: 0, life: AFTERIMAGE_LIFE })
  }

  /** Focused bright sparks at a successful parry, without adding more draw calls per spark. */
  sparks(at: THREE.Vector3, incoming: THREE.Vector3): void {
    const direction = incoming.clone().setY(0)
    if (direction.lengthSq() < 0.001) direction.set(1, 0, 0)
    direction.normalize()
    const side = new THREE.Vector3(-direction.z, 0, direction.x)
    const gold = new THREE.Color('#f4c477')
    const ember = new THREE.Color('#d88643')
    for (let i = 0; i < 10; i += 1) {
      const spread = (i - 4.5) / 4.5
      const velocity = direction.clone().multiplyScalar(2.1 + Math.random() * 1.7)
        .addScaledVector(side, spread * (0.6 + Math.random() * 0.5))
        .add(new THREE.Vector3(0, 0.65 + Math.random() * 1.25, 0))
      this.spawn({
        life: 0,
        max: 0.2 + Math.random() * 0.12,
        pos: at.clone(),
        vel: velocity,
        size: 0.55 + Math.random() * 0.45,
        color: i % 3 === 0 ? ember : gold,
        gravity: -4.8,
      })
    }
  }

  private spawn(p: Particle): void {
    if (this.particles.length >= MAX) this.particles.shift()
    this.particles.push(p)
  }

  update(dt: number): void {
    this.particles = this.particles.filter(p => (p.life += dt) < p.max)
    this.particles.forEach((p, i) => {
      p.vel.y += p.gravity * dt
      p.vel.multiplyScalar(1 - 2.2 * dt)
      p.pos.addScaledVector(p.vel, dt)
      const k = 1 - p.life / p.max
      this.dummy.position.copy(p.pos)
      this.dummy.scale.setScalar(p.size * k)
      this.dummy.rotation.set(p.life * 6, p.life * 4, 0)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
      this.mesh.setColorAt(i, p.color)
    })
    this.mesh.count = this.particles.length
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    for (let i = this.slashes.length - 1; i >= 0; i -= 1) {
      const slash = this.slashes[i]
      slash.age += dt
      const progress = Math.min(1, slash.age / slash.life)
      const fade = 1 - progress
      slash.mesh.scale.setScalar(0.72 + progress * 0.52)
      slash.mesh.position.y += dt * 0.22
      slash.material.opacity = 0.78 * fade * fade
      if (progress >= 1) this.removeSlash(i)
    }
    for (let i = this.afterimages.length - 1; i >= 0; i -= 1) {
      const afterimage = this.afterimages[i]
      afterimage.age += dt
      const progress = Math.min(1, afterimage.age / afterimage.life)
      afterimage.material.opacity = 0.25 * (1 - progress) ** 2
      if (progress >= 1) this.removeAfterimage(i)
    }
  }

  clear(): void {
    this.particles = []
    this.mesh.count = 0
    while (this.slashes.length) this.removeSlash(this.slashes.length - 1)
    while (this.afterimages.length) this.removeAfterimage(this.afterimages.length - 1)
  }

  private removeSlash(index: number): void {
    const [slash] = this.slashes.splice(index, 1)
    if (!slash) return
    this.root.remove(slash.mesh)
    slash.material.dispose()
  }

  private removeAfterimage(index: number): void {
    const [afterimage] = this.afterimages.splice(index, 1)
    if (!afterimage) return
    this.root.remove(afterimage.mesh)
    afterimage.material.dispose()
  }
}
