import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

const MAT = {
  robe: new THREE.MeshStandardMaterial({ color: '#292327', roughness: 0.96 }),
  bone: new THREE.MeshStandardMaterial({ color: '#b7a795', roughness: 0.91 }),
  iron: new THREE.MeshStandardMaterial({ color: '#62534c', roughness: 0.78, metalness: 0.18 }),
  ember: new THREE.MeshStandardMaterial({ color: '#cb5034', emissive: '#7b2119', emissiveIntensity: 1.35, roughness: 0.65 }),
  eye: new THREE.MeshStandardMaterial({ color: '#eb6a40', emissive: '#a62815', emissiveIntensity: 2.2, roughness: 0.5 }),
  shadow: new THREE.MeshBasicMaterial({ color: '#09080a', transparent: true, opacity: 0.46, depthWrite: false }),
}

export class Actor {
  readonly root = new THREE.Group()
  readonly visual = new THREE.Group()
  private mixer?: THREE.AnimationMixer
  private idle?: THREE.AnimationAction
  private walk?: THREE.AnimationAction
  private active?: THREE.AnimationAction
  private moving = false
  private scaleFactor = 1
  private readonly groundShadow: THREE.Mesh

  constructor(readonly kind: 'hero' | 'enemy' | 'boss') {
    this.root.add(this.visual)
    this.groundShadow = new THREE.Mesh(new THREE.CircleGeometry(kind === 'boss' ? 1.15 : 0.63, 24), MAT.shadow)
    this.groundShadow.rotation.x = -Math.PI / 2
    this.groundShadow.position.y = 0.025
    this.root.add(this.groundShadow)
    this.buildPlaceholder()
  }

  setModel(gltf: GLTF, targetHeight: number): void {
    const model = SkeletonUtils.clone(gltf.scene)
    model.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(model)
    const size = box.getSize(new THREE.Vector3())
    if (size.y <= 0.001) return
    this.scaleFactor = targetHeight / size.y
    model.scale.setScalar(this.scaleFactor)
    model.position.set(-((box.min.x + box.max.x) / 2) * this.scaleFactor, -box.min.y * this.scaleFactor, -((box.min.z + box.max.z) / 2) * this.scaleFactor)
    const front = new THREE.Group()
    front.rotation.y = Math.PI // Generated glTF models face +Z; gameplay uses -Z as forward.
    front.add(model)
    this.visual.clear()
    this.visual.add(front)
    this.mixer = new THREE.AnimationMixer(model)
    const clips = gltf.animations ?? []
    const idle = clips.find(c => /idle/i.test(c.name)) ?? clips[0]
    const walk = clips.find(c => /walk|run/i.test(c.name)) ?? clips[1] ?? idle
    this.idle = idle ? this.mixer.clipAction(idle) : undefined
    this.walk = walk ? this.mixer.clipAction(walk) : undefined
    this.setMoving(false, true)
  }

  setSize(multiplier: number): void {
    this.visual.scale.setScalar(multiplier)
    this.groundShadow.scale.setScalar(multiplier)
  }

  face(direction: THREE.Vector3): void {
    if (direction.lengthSq() < 0.0001) return
    const yaw = Math.atan2(-direction.x, -direction.z)
    let delta = (yaw - this.root.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI
    this.root.rotation.y += delta
  }

  setMoving(moving: boolean, immediate = false): void {
    if (this.moving === moving && !immediate) return
    this.moving = moving
    const next = moving ? this.walk : this.idle
    if (!next || next === this.active) return
    next.reset().play()
    if (immediate || !this.active) next.fadeIn(0.15)
    else next.crossFadeFrom(this.active, 0.14, true)
    this.active = next
  }

  update(dt: number, time: number, invulnerable = false): void {
    this.mixer?.update(dt)
    this.visual.position.y = this.mixer ? 0 : Math.sin(time * (this.kind === 'boss' ? 1.8 : 3.1) + this.root.position.x) * (this.moving ? 0.025 : 0.055)
    this.visual.visible = !invulnerable || Math.floor(time * 18) % 2 === 0
  }

  private buildPlaceholder(): void {
    const body = new THREE.Group()
    const robe = new THREE.Mesh(new THREE.ConeGeometry(this.kind === 'boss' ? 0.8 : 0.48, this.kind === 'boss' ? 1.55 : 1.15, 7), this.kind === 'hero' ? MAT.robe : MAT.bone)
    robe.position.y = 0.73
    robe.castShadow = true
    body.add(robe)
    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.45, 5, 9), this.kind === 'hero' ? MAT.robe : MAT.bone)
    chest.position.y = 1.35
    chest.castShadow = true
    body.add(chest)
    const head = new THREE.Mesh(new THREE.SphereGeometry(this.kind === 'boss' ? 0.36 : 0.25, 12, 9), this.kind === 'hero' ? MAT.bone : MAT.robe)
    head.position.y = 1.9
    head.scale.set(0.86, 1.18, 0.9)
    head.castShadow = true
    body.add(head)
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.16), MAT.iron)
    mask.position.set(0, 1.9, -0.2)
    body.add(mask)
    const eyeGeo = new THREE.SphereGeometry(0.045, 8, 6)
    for (const x of [-0.085, 0.085]) {
      const eye = new THREE.Mesh(eyeGeo, MAT.eye)
      eye.position.set(x, 1.94, -0.29)
      body.add(eye)
    }
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.2, 0.38), MAT.iron)
    shoulder.position.y = 1.48
    body.add(shoulder)
    const glow = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), MAT.ember)
    glow.position.set(0, 1.27, -0.32)
    body.add(glow)
    if (this.kind !== 'hero') {
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.55, 6), MAT.robe)
      hood.position.y = 2.16
      hood.rotation.y = Math.PI / 6
      body.add(hood)
    }
    this.visual.add(body)
  }
}
