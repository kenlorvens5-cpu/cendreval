import * as THREE from 'three'

export type Blocker = { minX: number; maxX: number; minZ: number; maxZ: number }
export type VillageBlockout = { group: THREE.Group; blockers: Blocker[] }

/** Temporary geometry for the opening scene only; materials and architecture are not final art decisions. */
export function buildVillageBlockout(): VillageBlockout {
  const group = new THREE.Group()
  const blockers: Blocker[] = []
  const stone = new THREE.MeshStandardMaterial({ color: '#55514c', roughness: 0.98 })
  const roof = new THREE.MeshStandardMaterial({ color: '#393633', roughness: 0.98 })
  const dark = new THREE.MeshStandardMaterial({ color: '#171615', roughness: 1 })
  const path = new THREE.MeshStandardMaterial({ color: '#625c54', roughness: 1 })
  const blood = new THREE.MeshStandardMaterial({ color: '#4d201d', roughness: 1 })
  const wood = new THREE.MeshStandardMaterial({ color: '#47423d', roughness: 0.98 })

  const ground = new THREE.Mesh(new THREE.BoxGeometry(36, 0.35, 30), stone)
  ground.position.set(0, -0.2, 0)
  ground.receiveShadow = true
  group.add(ground)

  const plaza = new THREE.Mesh(new THREE.CircleGeometry(4.8, 16), path)
  plaza.rotation.x = -Math.PI / 2
  plaza.position.set(0, -0.018, 0)
  plaza.receiveShadow = true
  group.add(plaza)

  const road = new THREE.Mesh(new THREE.BoxGeometry(4, 0.04, 13), path)
  road.position.set(0, 0.005, -8.5)
  road.receiveShadow = true
  group.add(road)

  const neighboringStreet = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.04, 3.2), path)
  neighboringStreet.name = 'village-neighboring-street'
  neighboringStreet.position.set(10.4, 0.005, 0)
  neighboringStreet.receiveShadow = true
  group.add(neighboringStreet)

  const addHouse = (x: number, z: number, width: number, depth: number): void => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(width, 3, depth), stone)
    wall.position.set(x, 1.5, z)
    wall.castShadow = true
    wall.receiveShadow = true
    group.add(wall)

    const top = new THREE.Mesh(new THREE.ConeGeometry(width * 0.78, 1.45, 4), roof)
    top.position.set(x, 3.65, z)
    top.rotation.y = Math.PI / 4
    top.castShadow = true
    group.add(top)

    // A dark rectangle indicates an open doorway without committing to a detailed house style.
    const doorway = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.75, 0.08), dark)
    doorway.position.set(x + width * 0.12, 0.9, z + depth / 2 + 0.045)
    group.add(doorway)
    blockers.push({ minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 })
  }

  addHouse(-10, -6.4, 5.2, 4.2)
  addHouse(10.2, -5.8, 4.8, 4.4)
  addHouse(-10.4, 6.5, 4.6, 4.2)
  addHouse(9.7, 7.1, 5.2, 4.6)

  // Blood marks loosely follow the road toward the woods, as described in the design notes.
  for (const [x, z, scale] of [[-0.55, -2.1, 1], [0.28, -4.3, 0.75], [-0.1, -6.6, 0.9], [0.45, -9.1, 0.68], [0.05, -11.1, 0.55]] as const) {
    const stain = new THREE.Mesh(new THREE.CircleGeometry(0.32 * scale, 9), blood)
    stain.rotation.x = -Math.PI / 2
    stain.rotation.z = (x + z) * 0.22
    stain.position.set(x, 0.03, z)
    stain.scale.set(1.2, 0.72, 1)
    group.add(stain)
  }

  // Sparse tree forms establish the forest edge; this remains a blockout, not a final forest asset.
  for (const [x, z] of [[-16, -13], [-11, -15], [-6, -14], [6, -15], [12, -14], [16, -12], [-16, 10], [16, 9]] as const) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.8, 6), wood)
    trunk.position.set(x, 1.4, z)
    trunk.castShadow = true
    group.add(trunk)
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), roof)
    crown.position.set(x, 3.2, z)
    crown.scale.set(1.05, 1.35, 1.05)
    crown.castShadow = true
    group.add(crown)
    blockers.push({ minX: x - 0.5, maxX: x + 0.5, minZ: z - 0.5, maxZ: z + 0.5 })
  }

  return { group, blockers }
}

export const VILLAGE_BOUNDS = { minX: -16.8, maxX: 16.8, minZ: -13.8, maxZ: 13.8 }
