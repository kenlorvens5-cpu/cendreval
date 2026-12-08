import * as THREE from 'three'
import type { EnemyCombatPhase } from './combat-core'
import type { PlaceholderEnemyKind } from './zone-blockout'
import { getSurfaceMaps } from './surface-textures'

export type EnemyVisualAnimator = (timeSeconds: number, phase: EnemyCombatPhase) => void

// Shared meshes/materials keep repeated enemies light while still giving each silhouette
// enough structure to read clearly from the isometric gameplay camera.
const geometry = {
  sphere: new THREE.SphereGeometry(1, 9, 7),
  sphereLow: new THREE.SphereGeometry(1, 7, 5),
  capsule: new THREE.CapsuleGeometry(0.5, 1, 3, 7),
  cone: new THREE.ConeGeometry(1, 1, 7),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 8),
  claw: new THREE.ConeGeometry(0.055, 0.34, 5),
  shadow: new THREE.CircleGeometry(1, 14),
}

const materials = {
  hide: new THREE.MeshStandardMaterial({ color: '#383630', roughness: 1, ...getSurfaceMaps('hide', 1.5, 1.5) }),
  hideDark: new THREE.MeshStandardMaterial({ color: '#211f1e', roughness: 1, ...getSurfaceMaps('hide', 1, 1) }),
  skin: new THREE.MeshStandardMaterial({ color: '#81766b', roughness: 0.96, ...getSurfaceMaps('bone', 1, 1) }),
  skinLight: new THREE.MeshStandardMaterial({ color: '#a09689', roughness: 0.98, ...getSurfaceMaps('bone', 1, 1) }),
  infected: new THREE.MeshStandardMaterial({ color: '#160f10', roughness: 0.9, emissive: '#190708', emissiveIntensity: 0.12 }),
  blackEye: new THREE.MeshStandardMaterial({ color: '#030303', roughness: 0.3, emissive: '#080303', emissiveIntensity: 0.22 }),
  cloth: new THREE.MeshStandardMaterial({ color: '#292522', roughness: 1, side: THREE.DoubleSide, ...getSurfaceMaps('cloth', 1.5, 1.5) }),
  robe: new THREE.MeshStandardMaterial({ color: '#c2bbab', roughness: 1, side: THREE.DoubleSide, ...getSurfaceMaps('cloth', 2, 2) }),
  blood: new THREE.MeshStandardMaterial({ color: '#541917', roughness: 0.9, ...getSurfaceMaps('blood', 1, 1) }),
  priestSkin: new THREE.MeshStandardMaterial({ color: '#958b7f', roughness: 0.96, ...getSurfaceMaps('bone', 1, 1) }),
  priestEye: new THREE.MeshStandardMaterial({ color: '#a51d17', emissive: '#8e100b', emissiveIntensity: 1.05, roughness: 0.45 }),
  tooth: new THREE.MeshStandardMaterial({ color: '#c8baa0', roughness: 0.8 }),
  shadow: new THREE.MeshBasicMaterial({ color: '#080706', transparent: true, opacity: 0.42, depthWrite: false }),
}

function part(parent: THREE.Object3D, shape: keyof typeof geometry, material: THREE.Material,
  position: [number, number, number], scale: [number, number, number], rotation?: [number, number, number]): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry[shape], material)
  mesh.position.set(...position)
  mesh.scale.set(...scale)
  if (rotation) mesh.rotation.set(...rotation)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function groundShadow(root: THREE.Group, radius: number): void {
  const shadow = part(root, 'shadow', materials.shadow, [0, 0.025, 0], [radius, radius * 0.67, 1])
  shadow.rotation.x = -Math.PI / 2
  shadow.castShadow = false
}

function buildBeast(root: THREE.Group): EnemyVisualAnimator {
  groundShadow(root, 0.7)
  const body = part(root, 'capsule', materials.hide, [0, 0.57, -0.02], [0.48, 0.43, 0.78], [Math.PI / 2, 0, 0])
  part(root, 'sphere', materials.hide, [0, 0.69, 0.49], [0.34, 0.31, 0.34])
  part(root, 'sphereLow', materials.hideDark, [0, 0.52, 0.77], [0.25, 0.17, 0.27])
  for (const side of [-1, 1]) {
    part(root, 'sphereLow', materials.blackEye, [side * 0.225, 0.76, 0.69], [0.065, 0.07, 0.045])
    const ear = part(root, 'cone', materials.hideDark, [side * 0.23, 0.98, 0.43], [0.13, 0.24, 0.1])
    ear.rotation.z = side * -0.26
    const shoulderVein = part(root, 'capsule', materials.infected, [side * 0.31, 0.7, 0.13], [0.035, 0.31, 0.04], [0.22, 0, side * -0.6])
    shoulderVein.castShadow = false
    for (const z of [-0.48, 0.43]) {
      const leg = new THREE.Group()
      leg.position.set(side * 0.31, 0.54, z)
      root.add(leg)
      part(leg, 'capsule', materials.hideDark, [0, -0.2, 0], [0.105, 0.34, 0.12], [0.12, 0, 0])
      part(leg, 'sphereLow', materials.hide, [0, -0.37, 0.07], [0.12, 0.09, 0.17])
      for (let toe = -1; toe <= 1; toe++) {
        const claw = part(leg, 'claw', materials.tooth, [toe * 0.065, -0.405, 0.19], [0.52, 0.48, 0.52], [Math.PI / 2, 0, 0])
        claw.castShadow = false
      }
      // Staggered gait gives the beast motion without creating animation objects per frame.
      leg.userData.side = side
      leg.userData.front = z > 0 ? 1 : -1
      leg.userData.gait = true
      root.userData.legs ??= []
      root.userData.legs.push(leg)
    }
  }
  return (time, phase) => {
    const legs = root.userData.legs as THREE.Group[]
    const stride = phase === 'attacking' ? 0.54 : phase === 'telegraphing' ? 0.12 : 0.22
    legs.forEach((leg, index) => {
      const offset = index % 2 === 0 ? 0 : Math.PI
      leg.rotation.x = Math.sin(time * 7.5 + offset) * stride
    })
    body.rotation.x = phase === 'telegraphing' ? -0.2 : Math.sin(time * 3.5) * 0.025
  }
}

function buildChildCreature(root: THREE.Group): EnemyVisualAnimator {
  const scale = 0.78
  root.scale.setScalar(scale)
  root.userData.baseModelScale = scale
  groundShadow(root, 0.49)
  const torso = new THREE.Group()
  torso.position.set(0, 0.83, -0.02)
  torso.rotation.x = -0.24
  root.add(torso)
  part(torso, 'capsule', materials.skin, [0, 0, 0], [0.27, 0.39, 0.27], [Math.PI / 2, 0, 0])
  part(torso, 'cylinder', materials.cloth, [0, -0.35, 0], [0.36, 0.43, 0.31], [0.1, 0, 0])
  const head = part(torso, 'sphere', materials.skinLight, [0, 0.52, 0.17], [0.31, 0.34, 0.3], [-0.13, 0, 0])
  part(torso, 'sphereLow', materials.infected, [0, 0.43, 0.436], [0.105, 0.055, 0.027]) // sealed, shadowed mouth
  for (const side of [-1, 1]) {
    part(torso, 'sphereLow', materials.blackEye, [side * 0.125, 0.57, 0.42], [0.075, 0.09, 0.035])
    const arm = new THREE.Group()
    arm.position.set(side * 0.27, 0.18, 0.04)
    arm.rotation.z = side * -0.3
    torso.add(arm)
    part(arm, 'capsule', materials.skin, [side * 0.02, -0.32, 0], [0.105, 0.34, 0.1], [0.08, 0, side * 0.12])
    part(arm, 'sphereLow', materials.skinLight, [side * 0.035, -0.58, 0.02], [0.12, 0.13, 0.11])
    for (let finger = -1; finger <= 1; finger++) {
      part(arm, 'claw', materials.infected, [side * 0.035 + finger * 0.06, -0.7, 0.06], [0.55, 0.56, 0.54], [0.16, 0, Math.PI])
    }
    arm.userData.side = side
    root.userData.arms ??= []
    root.userData.arms.push(arm)
  }
  for (const side of [-1, 1]) {
    const leg = new THREE.Group()
    leg.position.set(side * 0.14, 0.55, 0)
    root.add(leg)
    part(leg, 'capsule', materials.skin, [side * 0.015, -0.25, 0], [0.12, 0.33, 0.13], [0.16, 0, side * -0.16])
    part(leg, 'sphereLow', materials.hideDark, [side * 0.02, -0.47, 0.12], [0.13, 0.09, 0.2])
    root.userData.legs ??= []
    root.userData.legs.push(leg)
  }
  // Veins sit close to the silhouette so they remain legible at phone scale.
  for (const side of [-1, 1]) {
    const vein = part(torso, 'capsule', materials.infected, [side * 0.19, 0.04, 0.22], [0.025, 0.28, 0.022], [0, 0, side * 0.28])
    vein.castShadow = false
  }
  return (time, phase) => {
    const arms = root.userData.arms as THREE.Group[]
    const legs = root.userData.legs as THREE.Group[]
    const attack = phase === 'attacking' ? 0.45 : phase === 'telegraphing' ? 0.16 : 0
    arms.forEach((arm, index) => {
      const side = arm.userData.side as number
      arm.rotation.x = Math.sin(time * 5.8 + index * Math.PI) * 0.09 - attack * 0.7
      arm.rotation.z = side * (-0.3 - attack)
    })
    legs.forEach((leg, index) => { leg.rotation.x = Math.sin(time * 6 + index * Math.PI) * 0.14 })
    torso.rotation.z = Math.sin(time * 2.8) * 0.035
    head.rotation.x = -0.13 + Math.sin(time * 3.4) * 0.03 - attack * 0.2
  }
}

export function buildEnemyVisual(root: THREE.Group, kind: PlaceholderEnemyKind): EnemyVisualAnimator {
  return kind === 'beast' ? buildBeast(root) : buildChildCreature(root)
}

export type PriestVisualAnimator = (timeSeconds: number, phase?: EnemyCombatPhase) => void

export function buildPriestVisual(root: THREE.Group): PriestVisualAnimator {
  groundShadow(root, 0.78)
  const body = new THREE.Group()
  body.position.y = 1.42
  root.add(body)
  part(body, 'cylinder', materials.robe, [0, -0.51, 0], [0.41, 0.78, 0.37])
  part(body, 'cylinder', materials.robe, [0, 0.02, 0], [0.31, 0.46, 0.3])
  part(body, 'cylinder', materials.blood, [0, -0.61, 0.377], [0.09, 0.28, 0.012], [0.08, 0, 0.18])
  part(body, 'sphereLow', materials.blood, [-0.19, -0.43, 0.311], [0.12, 0.2, 0.018], [0, 0, 0.5])
  part(body, 'sphereLow', materials.blood, [0.22, -0.72, 0.27], [0.11, 0.16, 0.018], [0, 0, -0.65])
  const head = part(body, 'sphere', materials.priestSkin, [0, 0.55, 0.02], [0.24, 0.31, 0.23], [-0.07, 0, 0])
  part(body, 'sphereLow', materials.priestSkin, [0, 0.4, 0.22], [0.15, 0.12, 0.115], [0.18, 0, 0])
  part(body, 'sphereLow', materials.infected, [0, 0.35, 0.317], [0.12, 0.045, 0.025])
  for (const side of [-1, 1]) {
    part(body, 'sphereLow', materials.priestEye, [side * 0.095, 0.59, 0.222], [0.04, 0.045, 0.024])
    const fang = part(body, 'claw', materials.tooth, [side * 0.067, 0.329, 0.33], [0.52, 0.55, 0.48], [Math.PI, 0, 0])
    fang.castShadow = false
    const arm = new THREE.Group()
    arm.position.set(side * 0.36, 0.05, 0)
    body.add(arm)
    part(arm, 'capsule', materials.robe, [side * 0.09, -0.24, 0], [0.15, 0.42, 0.16], [0, 0, side * -0.2])
    part(arm, 'sphereLow', materials.priestSkin, [side * 0.15, -0.53, 0.05], [0.13, 0.12, 0.12])
    for (let finger = -1; finger <= 1; finger++) {
      const claw = part(arm, 'claw', materials.tooth, [side * 0.15 + finger * 0.065, -0.65, 0.12], [0.64, 0.76, 0.55], [0.1, 0, Math.PI])
      claw.castShadow = false
    }
    arm.userData.side = side
    root.userData.arms ??= []
    root.userData.arms.push(arm)
  }
  return (time, phase = 'waiting') => {
    const arms = root.userData.arms as THREE.Group[]
    const threat = phase === 'telegraphing' ? 0.35 : phase === 'attacking' ? 0.72 : 0
    arms.forEach(arm => {
      const side = arm.userData.side as number
      arm.rotation.x = Math.sin(time * 2.4 + side) * 0.035 - threat * 0.25
      arm.rotation.z = side * (-0.2 - threat * 0.55)
    })
    body.rotation.z = Math.sin(time * 1.6) * 0.018
    head.rotation.x = -0.07 + Math.sin(time * 2.1) * 0.02 + threat * 0.06
  }
}
