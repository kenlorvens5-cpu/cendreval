import * as THREE from 'three'
import { getSurfaceMaps } from './surface-textures'

export type Blocker = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export type VillageBlockout = {
  group: THREE.Group
  blockers: Blocker[]
}

function makeMasonryTexture(): THREE.DataTexture {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  const hash = (x: number, y: number): number => {
    const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return value - Math.floor(value)
  }

  for (let y = 0; y < size; y += 1) {
    const row = Math.floor(y / 16)
    for (let x = 0; x < size; x += 1) {
      const offset = row % 2 === 0 ? 0 : 16
      const brickX = (x + offset) % 32
      const mortar = y % 16 < 2 || brickX < 2
      const grain = hash(x, y)
      const weathering = Math.sin(x * 0.09 + Math.sin(y * 0.13) * 2) * 5
      const base = mortar ? 58 + grain * 15 : 112 + grain * 34 + weathering
      const index = (y * size + x) * 4
      data[index] = Math.max(0, Math.min(255, base * 1.03))
      data[index + 1] = Math.max(0, Math.min(255, base * 0.99))
      data[index + 2] = Math.max(0, Math.min(255, base * 0.93))
      data[index + 3] = 255
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(4, 2)
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

/**
 * Cendreval — village d'ouverture.
 *
 * Cette scène reste procédurale afin de pouvoir être facilement remplacée
 * plus tard par de vrais assets 3D sans modifier le système de gameplay.
 */
export function buildVillageBlockout(): VillageBlockout {
  const group = new THREE.Group()
  const blockers: Blocker[] = []

  // ---------------------------------------------------------------------------
  // Materials
  // ---------------------------------------------------------------------------

  const masonryTexture = makeMasonryTexture()
  const masonrySurface = getSurfaceMaps('stone', 4, 2)
  const slateSurface = getSurfaceMaps('slate', 5, 5)
  const woodSurface = getSurfaceMaps('bark', 2, 1)
  const earthSurface = getSurfaceMaps('path', 4, 4)
  const soilSurface = getSurfaceMaps('soil', 7, 6)
  const bloodSurface = getSurfaceMaps('blood', 1, 1)
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: '#eee4d1',
    roughness: 1,
    ...soilSurface,
  })
  const stoneMaterial = new THREE.MeshStandardMaterial({
    color: '#c8bcaa',
    roughness: 0.96,
    map: masonryTexture,
    normalMap: masonrySurface.normalMap,
  })

  const stoneDarkMaterial = new THREE.MeshStandardMaterial({
    color: '#827a70',
    roughness: 1,
    map: masonryTexture,
    normalMap: masonrySurface.normalMap,
  })

  const roofMaterial = new THREE.MeshStandardMaterial({
    color: '#fff1dc',
    roughness: 1,
    ...getSurfaceMaps('slate', 3, 5),
  })

  const roofEdgeMaterial = new THREE.MeshStandardMaterial({
    color: '#8a8175',
    roughness: 1,
    ...slateSurface,
  })

  const woodMaterial = new THREE.MeshStandardMaterial({
    color: '#f3dfc3',
    roughness: 1,
    ...woodSurface,
  })

  const woodDarkMaterial = new THREE.MeshStandardMaterial({
    color: '#c2a98c',
    roughness: 1,
    ...woodSurface,
  })

  const roadMaterial = new THREE.MeshStandardMaterial({
    color: '#efe2ca',
    roughness: 1,
    ...earthSurface,
  })

  const dirtMaterial = new THREE.MeshStandardMaterial({
    color: '#e1d0b7',
    roughness: 1,
    ...soilSurface,
  })

  const darkMaterial = new THREE.MeshStandardMaterial({
    color: '#11100f',
    roughness: 1,
  })

  const glassMaterial = new THREE.MeshStandardMaterial({
    color: '#6c7774',
    roughness: 0.82,
    metalness: 0.05,
    ...getSurfaceMaps('slate', 3, 3),
  })

  const bloodMaterial = new THREE.MeshStandardMaterial({
    color: '#d7b6a7',
    roughness: 0.45,
    ...bloodSurface,
  })

  const bloodDarkMaterial = new THREE.MeshStandardMaterial({
    color: '#8b5c55',
    roughness: 0.76,
    ...getSurfaceMaps('blood', 2, 2),
  })

  const mossMaterial = new THREE.MeshStandardMaterial({
    color: '#aeb59a',
    roughness: 1,
    ...getSurfaceMaps('canopy', 2, 1),
  })

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  const addBox = (
    geometry: THREE.BoxGeometry,
    material: THREE.Material,
    position: THREE.Vector3,
    options: {
      castShadow?: boolean
      receiveShadow?: boolean
      name?: string
    } = {},
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.copy(position)
    mesh.castShadow = options.castShadow ?? false
    mesh.receiveShadow = options.receiveShadow ?? false

    if (options.name) {
      mesh.name = options.name
    }

    group.add(mesh)
    return mesh
  }

  const addPathSegment = (
    start: readonly [number, number],
    end: readonly [number, number],
    width: number,
    name: string,
  ): void => {
    const dx = end[0] - start[0]
    const dz = end[1] - start[1]
    const length = Math.hypot(dx, dz)
    const segment = addBox(
      new THREE.BoxGeometry(length, 0.035, width),
      dirtMaterial,
      new THREE.Vector3((start[0] + end[0]) / 2, 0.006, (start[1] + end[1]) / 2),
      { receiveShadow: true, name },
    )
    segment.rotation.y = -Math.atan2(dz, dx)
    segment.castShadow = false
  }

  // ---------------------------------------------------------------------------
  // Ground
  // ---------------------------------------------------------------------------

  const ground = addBox(
    new THREE.BoxGeometry(36, 0.35, 30),
    groundMaterial,
    new THREE.Vector3(0, -0.2, 0),
    {
      receiveShadow: true,
      name: 'village-ground',
    },
  )

  ground.castShadow = false

  // ---------------------------------------------------------------------------
  // Central plaza
  // ---------------------------------------------------------------------------

  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(5.2, 24),
    roadMaterial,
  )

  plaza.rotation.x = -Math.PI / 2
  plaza.position.set(0, -0.015, 0)
  plaza.receiveShadow = true
  plaza.name = 'village-central-plaza'

  group.add(plaza)

  // Slightly irregular stones around the plaza.
  const plazaStoneMaterial = new THREE.MeshStandardMaterial({
    color: '#e3d9c9',
    roughness: 1,
    ...getSurfaceMaps('stone', 3, 2),
  })

  const plazaStoneCount = 18

  for (let i = 0; i < plazaStoneCount; i += 1) {
    const angle = (i / plazaStoneCount) * Math.PI * 2
    const radius = 4.35 + Math.sin(i * 2.1) * 0.14

    const stone = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.08, 0.42),
      plazaStoneMaterial,
    )

    stone.position.set(
      Math.cos(angle) * radius,
      0.025,
      Math.sin(angle) * radius,
    )

    stone.rotation.y = angle + Math.PI / 2 + Math.sin(i * 1.7) * 0.09
    stone.receiveShadow = true

    group.add(stone)
  }

  // ---------------------------------------------------------------------------
  // Main road toward the woods
  // ---------------------------------------------------------------------------

  const mainRoad = addBox(
    new THREE.BoxGeometry(4.4, 0.045, 13.5),
    roadMaterial,
    new THREE.Vector3(0, 0.005, -8.5),
    {
      receiveShadow: true,
      name: 'village-road-to-woods',
    },
  )

  mainRoad.castShadow = false

  // Cross street.
  const neighboringStreet = addBox(
    new THREE.BoxGeometry(12.8, 0.045, 3.2),
    roadMaterial,
    new THREE.Vector3(10.4, 0.005, 0),
    {
      receiveShadow: true,
      name: 'village-neighboring-street',
    },
  )

  neighboringStreet.castShadow = false

  // Smaller dirt paths.
  const leftPath = addBox(
    new THREE.BoxGeometry(2.2, 0.035, 8.5),
    dirtMaterial,
    new THREE.Vector3(-6.5, 0.006, 3.3),
    {
      receiveShadow: true,
      name: 'village-left-path',
    },
  )

  leftPath.castShadow = false

  const rightPath = addBox(
    new THREE.BoxGeometry(1.8, 0.035, 8.5),
    dirtMaterial,
    new THREE.Vector3(6.0, 0.006, 3.2),
    {
      receiveShadow: true,
      name: 'village-right-path',
    },
  )

  rightPath.castShadow = false

  // A short alley curls back to the plaza; a longer eastern lane rejoins the
  // road to the woods. Both branches remain walkable without changing blockers.
  addPathSegment([-6.5, 7.2], [-3.35, 3.5], 2.0, 'village-short-alley-loop')
  addPathSegment([14.0, 0.0], [14.0, -10.7], 2.25, 'village-peripheral-lane')
  addPathSegment([14.0, -10.7], [1.8, -10.7], 2.2, 'village-peripheral-return')

  // One instanced paving set gives the paths a hand-laid, uneven edge at low draw cost.
  const routePaverPositions: ReadonlyArray<readonly [number, number]> = [
    [-1.25, -3.1], [1.1, -4.8], [-0.35, -6.7], [0.85, -9.2],
    [-5.65, 2.1], [-5.8, 4.2], [-5.35, 6.2], [-4.8, 5.0], [-4.1, 4.0],
    [7.2, 0.1], [9.5, -0.1], [12.1, 0.2], [13.8, -2.0], [14.0, -4.4],
    [13.8, -6.7], [13.6, -8.8], [11.8, -10.6], [9.4, -10.5],
    [6.8, -10.8], [4.5, -10.6], [2.7, -10.7],
  ]
  const routePavers = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.38, 0),
    new THREE.MeshStandardMaterial({ color: '#d8cfbe', roughness: 1, ...getSurfaceMaps('stone', 2, 2) }),
    routePaverPositions.length,
  )
  const paverTransform = new THREE.Object3D()
  routePaverPositions.forEach(([x, z], index) => {
    paverTransform.position.set(x, 0.06, z)
    paverTransform.rotation.set(0, (index * 1.71) % Math.PI, 0)
    paverTransform.scale.set(
      0.9 + (index % 3) * 0.08,
      0.12,
      0.78 + (index % 4) * 0.08,
    )
    paverTransform.updateMatrix()
    routePavers.setMatrixAt(index, paverTransform.matrix)
  })
  routePavers.instanceMatrix.needsUpdate = true
  routePavers.receiveShadow = true
  routePavers.name = 'village-route-paving-instanced'
  group.add(routePavers)

  // ---------------------------------------------------------------------------
  // House builder
  // ---------------------------------------------------------------------------

  const addHouse = (
    x: number,
    z: number,
    width: number,
    depth: number,
    rotation = 0,
  ): void => {
    const house = new THREE.Group()

    house.position.set(x, 0, z)
    house.rotation.y = rotation

    // Main walls.
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(width, 3, depth),
      stoneMaterial,
    )

    wall.position.y = 1.5
    wall.castShadow = true
    wall.receiveShadow = true
    house.add(wall)

    // Lower darker stone band.
    const lowerBand = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.06, 0.48, depth + 0.06),
      stoneDarkMaterial,
    )

    lowerBand.position.y = 0.34
    lowerBand.castShadow = true
    lowerBand.receiveShadow = true
    house.add(lowerBand)

    // Steep paired roof planes and stone gables give the houses a grounded medieval silhouette.
    const roofRise = 1.38
    const roofHalfSpan = width * 0.55
    const roofAngle = Math.atan2(roofRise, roofHalfSpan)
    const roofSlopeLength = Math.hypot(roofHalfSpan, roofRise)
    const roofDepth = depth + 0.5
    const roofGeometry = new THREE.BoxGeometry(roofSlopeLength, 0.16, roofDepth)

    const roofLeft = new THREE.Mesh(roofGeometry, roofMaterial)
    roofLeft.position.set(-roofHalfSpan / 2, 3.69, 0)
    roofLeft.rotation.z = roofAngle
    roofLeft.castShadow = true
    roofLeft.receiveShadow = true
    roofLeft.name = 'village-house-roof-left'
    house.add(roofLeft)

    const roofRight = new THREE.Mesh(roofGeometry, roofMaterial)
    roofRight.position.set(roofHalfSpan / 2, 3.69, 0)
    roofRight.rotation.z = -roofAngle
    roofRight.castShadow = true
    roofRight.receiveShadow = true
    roofRight.name = 'village-house-roof-right'
    house.add(roofRight)

    const gableShape = new THREE.Shape()
    gableShape.moveTo(-width / 2, 0)
    gableShape.lineTo(width / 2, 0)
    gableShape.lineTo(0, roofRise)
    gableShape.closePath()
    const gableGeometry = new THREE.ShapeGeometry(gableShape)

    const frontGable = new THREE.Mesh(gableGeometry, stoneMaterial)
    frontGable.position.set(0, 3, depth / 2 + 0.015)
    frontGable.castShadow = true
    frontGable.receiveShadow = true
    house.add(frontGable)

    const rearGable = new THREE.Mesh(gableGeometry, stoneMaterial)
    rearGable.position.set(0, 3, -depth / 2 - 0.015)
    rearGable.rotation.y = Math.PI
    rearGable.castShadow = true
    rearGable.receiveShadow = true
    house.add(rearGable)

    const ridgeBeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.15, roofDepth + 0.12),
      roofEdgeMaterial,
    )
    ridgeBeam.position.y = 4.38
    ridgeBeam.castShadow = true
    house.add(ridgeBeam)

    // Door.
    const doorway = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 1.8, 0.1),
      darkMaterial,
    )

    doorway.position.set(
      width * 0.08,
      0.9,
      depth / 2 + 0.055,
    )

    house.add(doorway)

    // The door leaf is left swung outward, making the abandoned interior read as open.
    const openDoorLeaf = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 1.72, 0.09),
      woodDarkMaterial,
    )
    openDoorLeaf.position.set(width * 0.08 - 0.25, 0.88, depth / 2 + 0.12)
    openDoorLeaf.rotation.y = -0.92
    openDoorLeaf.castShadow = true
    openDoorLeaf.name = 'village-open-door-leaf'
    house.add(openDoorLeaf)

    // Wooden door frame.
    const doorFrameLeft = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 1.95, 0.18),
      woodDarkMaterial,
    )

    doorFrameLeft.position.set(
      width * 0.08 - 0.52,
      0.98,
      depth / 2 + 0.08,
    )

    doorFrameLeft.castShadow = true
    house.add(doorFrameLeft)

    const doorFrameRight = doorFrameLeft.clone()
    doorFrameRight.position.x += 1.04
    house.add(doorFrameRight)

    const doorFrameTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.14, 0.18),
      woodDarkMaterial,
    )

    doorFrameTop.position.set(
      width * 0.08,
      1.92,
      depth / 2 + 0.08,
    )

    doorFrameTop.castShadow = true
    house.add(doorFrameTop)

    // Windows.
    const addWindow = (
      windowX: number,
      windowZ: number,
      rotationY: number,
    ): void => {
      const outerArch = new THREE.Shape()
      outerArch.moveTo(-0.5, -0.48)
      outerArch.lineTo(-0.5, 0.14)
      outerArch.quadraticCurveTo(-0.47, 0.66, 0, 0.91)
      outerArch.quadraticCurveTo(0.47, 0.66, 0.5, 0.14)
      outerArch.lineTo(0.5, -0.48)
      outerArch.closePath()
      const opening = new THREE.Path()
      opening.moveTo(-0.35, -0.34)
      opening.lineTo(-0.35, 0.15)
      opening.quadraticCurveTo(-0.32, 0.5, 0, 0.69)
      opening.quadraticCurveTo(0.32, 0.5, 0.35, 0.15)
      opening.lineTo(0.35, -0.34)
      opening.closePath()
      outerArch.holes.push(opening)

      const frame = new THREE.Mesh(
        new THREE.ExtrudeGeometry(outerArch, { depth: 0.14, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.025, bevelThickness: 0.025, curveSegments: 6 }),
        woodDarkMaterial,
      )
      frame.position.set(windowX, 1.55, windowZ)
      frame.rotation.y = rotationY
      frame.castShadow = true
      house.add(frame)

      const glassShape = new THREE.Shape()
      glassShape.moveTo(-0.34, -0.34)
      glassShape.lineTo(-0.34, 0.15)
      glassShape.quadraticCurveTo(-0.31, 0.49, 0, 0.67)
      glassShape.quadraticCurveTo(0.31, 0.49, 0.34, 0.15)
      glassShape.lineTo(0.34, -0.34)
      glassShape.closePath()
      const glass = new THREE.Mesh(new THREE.ShapeGeometry(glassShape, 6), glassMaterial)
      const outward = Math.sign(windowZ) || 1
      glass.position.set(windowX, 1.55, windowZ + outward * 0.085)
      glass.rotation.y = rotationY
      house.add(glass)

      const verticalBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.74, 0.07),
        woodDarkMaterial,
      )

      verticalBar.position.set(windowX, 1.57, windowZ + outward * 0.11)
      verticalBar.rotation.y = rotationY
      house.add(verticalBar)

      const horizontalBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.055, 0.07),
        woodDarkMaterial,
      )

      horizontalBar.position.set(windowX, 1.43, windowZ + outward * 0.11)
      horizontalBar.rotation.y = rotationY
      house.add(horizontalBar)
    }

    addWindow(-width * 0.25, depth / 2 + 0.07, 0)
    addWindow(width * 0.25, -depth / 2 - 0.07, 0)

    // Heavy wooden beams.
    const verticalBeamLeft = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 3.1, 0.18),
      woodMaterial,
    )

    verticalBeamLeft.position.set(
      -width / 2 + 0.12,
      1.55,
      depth / 2 + 0.1,
    )

    verticalBeamLeft.castShadow = true
    house.add(verticalBeamLeft)

    const verticalBeamRight = verticalBeamLeft.clone()

    verticalBeamRight.position.x = width / 2 - 0.12
    house.add(verticalBeamRight)

    const horizontalBeam = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.18, 0.2),
      woodMaterial,
    )

    horizontalBeam.position.set(0, 2.35, depth / 2 + 0.1)
    horizontalBeam.castShadow = true
    house.add(horizontalBeam)

    // Small chimney.
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 1.15, 0.55),
      stoneDarkMaterial,
    )

    chimney.position.set(
      width * 0.25,
      4.0,
      -depth * 0.15,
    )

    chimney.castShadow = true
    chimney.receiveShadow = true
    house.add(chimney)

    // Weathered slate shingles break up the plain roof planes while sharing one draw per house.
    const shingleLength = 0.58
    const shingleWidth = 0.5
    const shingleDepth = 0.12
    const shingleGeometry = new THREE.BoxGeometry(shingleLength, shingleDepth, shingleWidth)
    const shingleMaterial = new THREE.MeshStandardMaterial({ color: '#fff0d9', roughness: 1, ...slateSurface })
    const shingleColumns = Math.max(4, Math.floor(roofSlopeLength / shingleLength))
    const shingleRows = Math.max(4, Math.floor(roofDepth / shingleWidth))
    const shingles = new THREE.InstancedMesh(shingleGeometry, shingleMaterial, shingleColumns * shingleRows * 2)
    const shingle = new THREE.Object3D()
    const slateTones = ['#cec2b0', '#b9ae9f', '#ddd2bf', '#c2b7a6']
    let shingleIndex = 0
    for (const side of [-1, 1]) {
      const slopeRotation = side < 0 ? roofAngle : Math.PI - roofAngle
      for (let row = 0; row < shingleRows; row += 1) {
        const courseOffset = (row % 2) * shingleLength * 0.5
        for (let column = 0; column < shingleColumns; column += 1) {
          const distanceAlongSlope = shingleLength * (column + 0.5) + courseOffset
          if (distanceAlongSlope > roofSlopeLength - shingleLength * 0.48) continue
          const eaveX = side < 0 ? -roofHalfSpan / 2 : roofHalfSpan / 2
          shingle.position.set(
            eaveX + side * Math.cos(roofAngle) * distanceAlongSlope,
            3 + Math.sin(roofAngle) * distanceAlongSlope + shingleDepth * 0.72,
            -roofDepth / 2 + (row + 0.5) * shingleWidth,
          )
          shingle.rotation.set(0, 0, slopeRotation)
          shingle.scale.set(0.96 + (row % 3) * 0.025, 1, 0.94 + (column % 2) * 0.04)
          shingle.updateMatrix()
          shingles.setMatrixAt(shingleIndex, shingle.matrix)
          shingles.setColorAt(shingleIndex, new THREE.Color(slateTones[(row * 3 + column + (side < 0 ? 0 : 1)) % slateTones.length]))
          shingleIndex += 1
        }
      }
    }
    shingles.count = shingleIndex
    shingles.instanceMatrix.needsUpdate = true
    if (shingles.instanceColor) shingles.instanceColor.needsUpdate = true
    shingles.castShadow = true
    shingles.receiveShadow = true
    shingles.name = 'village-house-weathered-slate-shingles'
    house.add(shingles)

    // A little moss near the bottom of the wall.
    const moss = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.7, 0.12, 0.12),
      mossMaterial,
    )

    moss.position.set(0, 0.58, depth / 2 + 0.08)
    house.add(moss)

    group.add(house)

    // The whole house remains a gameplay blocker.
    const cos = Math.abs(Math.cos(rotation))
    const sin = Math.abs(Math.sin(rotation))

    const rotatedWidth = width * cos + depth * sin
    const rotatedDepth = width * sin + depth * cos

    blockers.push({
      minX: x - rotatedWidth / 2,
      maxX: x + rotatedWidth / 2,
      minZ: z - rotatedDepth / 2,
      maxZ: z + rotatedDepth / 2,
    })
  }

  // Four main houses around the village.
  addHouse(-10, -6.4, 5.2, 4.2, 0.02)
  addHouse(10.2, -5.8, 4.8, 4.4, -0.04)
  addHouse(-10.4, 6.5, 4.6, 4.2, -0.03)
  addHouse(9.7, 7.1, 5.2, 4.6, 0.05)

  // ---------------------------------------------------------------------------
  // Central abandoned well
  // ---------------------------------------------------------------------------

  const well = new THREE.Group()
  well.position.set(0, 0, 0)

  const wellBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.35, 1.45, 0.65, 12),
    stoneDarkMaterial,
  )

  wellBase.position.y = 0.32
  wellBase.castShadow = true
  wellBase.receiveShadow = true
  well.add(wellBase)

  const wellOpening = new THREE.Mesh(
    new THREE.CylinderGeometry(0.88, 0.88, 0.18, 12),
    darkMaterial,
  )

  wellOpening.position.y = 0.69
  well.add(wellOpening)

  const wellTop = new THREE.Mesh(
    new THREE.TorusGeometry(1.0, 0.18, 6, 12),
    stoneMaterial,
  )

  wellTop.rotation.x = Math.PI / 2
  wellTop.position.y = 0.76
  wellTop.castShadow = true
  well.add(wellTop)

  const wellPostLeft = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 2.1, 0.18),
    woodDarkMaterial,
  )

  wellPostLeft.position.set(-0.9, 1.55, 0)
  wellPostLeft.castShadow = true
  well.add(wellPostLeft)

  const wellPostRight = wellPostLeft.clone()
  wellPostRight.position.x = 0.9
  well.add(wellPostRight)

  const wellRoof = new THREE.Mesh(
    new THREE.ConeGeometry(1.35, 0.8, 4),
    roofMaterial,
  )

  wellRoof.position.y = 2.6
  wellRoof.rotation.y = Math.PI / 4
  wellRoof.castShadow = true
  well.add(wellRoof)

  group.add(well)

  // ---------------------------------------------------------------------------
  // Small environmental props
  // ---------------------------------------------------------------------------

  const addBarrel = (x: number, z: number, rotation = 0): void => {
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.48, 0.85, 10),
      woodMaterial,
    )

    barrel.position.set(x, 0.43, z)
    barrel.rotation.z = Math.PI / 2
    barrel.rotation.y = rotation
    barrel.castShadow = true
    barrel.receiveShadow = true
    group.add(barrel)

    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.43, 0.045, 5, 10),
      woodDarkMaterial,
    )

    ring1.rotation.y = Math.PI / 2
    ring1.position.copy(barrel.position)
    ring1.position.x -= 0.25
    ring1.rotation.z = Math.PI / 2
    ring1.rotation.y = rotation
    group.add(ring1)

    const ring2 = ring1.clone()
    ring2.position.x += 0.5
    group.add(ring2)
  }

  const addCrate = (x: number, z: number, size = 0.75): void => {
    const crate = addBox(
      new THREE.BoxGeometry(size, size, size),
      woodMaterial,
      new THREE.Vector3(x, size / 2, z),
      {
        castShadow: true,
        receiveShadow: true,
        name: 'village-crate',
      },
    )

    crate.rotation.y = 0.15
  }

  addBarrel(-5.9, -2.5, 0.2)
  addBarrel(6.1, -2.2, -0.25)
  addBarrel(7.1, 4.8, 0.4)

  addCrate(-6.4, -3.1)
  addCrate(-5.8, -3.65, 0.62)
  addCrate(6.8, -3.0)
  addCrate(7.45, -3.2, 0.6)

  // ---------------------------------------------------------------------------
  // Broken fences
  // ---------------------------------------------------------------------------

  const addFence = (
    x: number,
    z: number,
    length: number,
    rotation = 0,
  ): void => {
    const fence = new THREE.Group()

    fence.position.set(x, 0, z)
    fence.rotation.y = rotation

    const postCount = Math.max(2, Math.floor(length / 1.4))

    for (let i = 0; i < postCount; i += 1) {
      const t = postCount === 1 ? 0.5 : i / (postCount - 1)

      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 1.05, 0.16),
        woodDarkMaterial,
      )

      post.position.set(
        -length / 2 + t * length,
        0.52,
        0,
      )

      post.rotation.z =
        i % 2 === 0 ? 0.02 : -0.08

      post.castShadow = true
      fence.add(post)
    }

    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(length, 0.14, 0.12),
      woodMaterial,
    )

    rail.position.y = 0.62
    rail.castShadow = true
    fence.add(rail)

    const lowerRail = rail.clone()
    lowerRail.position.y = 0.32
    fence.add(lowerRail)

    group.add(fence)
  }

  addFence(-5.8, 8.8, 5.0, 0.03)
  addFence(5.8, 8.9, 4.6, -0.02)

  // ---------------------------------------------------------------------------
  // Blood trail toward the woods
  // ---------------------------------------------------------------------------

  const bloodTrail: ReadonlyArray<
    readonly [number, number, number, number]
  > = [
    [-0.55, -2.1, 1.0, 0.0],
    [0.28, -4.3, 0.75, 0.45],
    [-0.1, -6.6, 0.9, -0.2],
    [0.45, -9.1, 0.68, 0.3],
    [0.05, -11.1, 0.55, -0.4],
    [-0.32, -12.0, 0.36, 0.2],
  ]

  for (const [x, z, scale, rotation] of bloodTrail) {
    const stain = new THREE.Mesh(
      new THREE.CircleGeometry(0.36 * scale, 12),
      bloodMaterial,
    )

    stain.rotation.x = -Math.PI / 2
    stain.rotation.z = rotation
    stain.position.set(x, 0.035, z)
    stain.scale.set(1.35, 0.7, 1)
    stain.receiveShadow = true

    group.add(stain)
  }

  // Small darker spots around the main trail.
  const bloodDrops: ReadonlyArray<readonly [number, number, number]> = [
    [-0.9, -3.0, 0.2],
    [0.7, -5.2, 0.16],
    [-0.55, -7.5, 0.14],
    [0.85, -8.1, 0.18],
    [-0.5, -10.2, 0.13],
    [0.5, -10.8, 0.11],
  ]

  for (const [x, z, size] of bloodDrops) {
    const drop = new THREE.Mesh(
      new THREE.CircleGeometry(size, 8),
      bloodDarkMaterial,
    )

    drop.rotation.x = -Math.PI / 2
    drop.position.set(x, 0.037, z)
    group.add(drop)
  }

  // ---------------------------------------------------------------------------
  // Forest edge
  // ---------------------------------------------------------------------------

  const addTree = (
    x: number,
    z: number,
    scale: number,
  ): void => {
    const tree = new THREE.Group()

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.24 * scale,
        0.38 * scale,
        3.0 * scale,
        7,
      ),
      woodDarkMaterial,
    )

    trunk.position.y = 1.5 * scale
    trunk.castShadow = true
    trunk.receiveShadow = true
    tree.add(trunk)

    const lowerCrown = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.15 * scale, 0),
      roofMaterial,
    )

    lowerCrown.position.y = 3.1 * scale
    lowerCrown.scale.set(1.0, 1.25, 1.0)
    lowerCrown.castShadow = true
    tree.add(lowerCrown)

    const upperCrown = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.85 * scale, 0),
      roofEdgeMaterial,
    )

    upperCrown.position.y = 4.0 * scale
    upperCrown.scale.set(1.1, 1.25, 1.1)
    upperCrown.castShadow = true
    tree.add(upperCrown)

    tree.position.set(x, 0, z)

    group.add(tree)

    blockers.push({
      minX: x - 0.55 * scale,
      maxX: x + 0.55 * scale,
      minZ: z - 0.55 * scale,
      maxZ: z + 0.55 * scale,
    })
  }

  const forestTrees: ReadonlyArray<
    readonly [number, number, number]
  > = [
    [-16.0, -13.0, 1.05],
    [-12.0, -14.6, 0.9],
    [-7.0, -14.4, 1.1],
    [6.0, -14.8, 1.0],
    [11.5, -14.1, 0.95],
    [16.0, -12.0, 1.15],
    [-16.0, 10.5, 1.0],
    [16.0, 9.2, 1.05],
  ]

  for (const [x, z, scale] of forestTrees) {
    addTree(x, z, scale)
  }

  // ---------------------------------------------------------------------------
  // Dead vegetation
  // ---------------------------------------------------------------------------

  const addDeadBush = (
    x: number,
    z: number,
    scale: number,
  ): void => {
    const bush = new THREE.Group()

    for (let i = 0; i < 5; i += 1) {
      const branch = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.025 * scale,
          0.05 * scale,
          0.9 * scale,
          5,
        ),
        woodDarkMaterial,
      )

      branch.position.set(
        (i - 2) * 0.12 * scale,
        0.42 * scale,
        Math.sin(i * 1.8) * 0.12 * scale,
      )

      branch.rotation.z =
        (i - 2) * 0.18

      branch.rotation.x =
        (i % 2 === 0 ? 1 : -1) * 0.18

      branch.castShadow = true
      bush.add(branch)
    }

    bush.position.set(x, 0, z)
    bush.scale.setScalar(scale)

    group.add(bush)
  }

  addDeadBush(-7.4, -1.5, 1.0)
  addDeadBush(7.4, -1.1, 0.85)
  addDeadBush(-7.2, 5.0, 0.9)
  addDeadBush(7.0, 5.4, 1.0)
  addDeadBush(-4.8, 11.0, 0.8)
  addDeadBush(4.6, 11.2, 0.75)

  // ---------------------------------------------------------------------------
  // Small debris
  // ---------------------------------------------------------------------------

  const debrisPositions: ReadonlyArray<
    readonly [number, number, number]
  > = [
    [-8.1, -4.1, 0.22],
    [-8.5, 2.1, 0.18],
    [8.0, 2.6, 0.2],
    [7.4, 6.4, 0.16],
    [-8.0, 7.5, 0.2],
  ]

  for (const [x, z, size] of debrisPositions) {
    const debris = new THREE.Mesh(
      new THREE.DodecahedronGeometry(size, 0),
      stoneDarkMaterial,
    )

    debris.position.set(x, size * 0.45, z)
    debris.rotation.set(
      x * 0.1,
      z * 0.13,
      x * 0.07,
    )

    debris.castShadow = true
    debris.receiveShadow = true

    group.add(debris)
  }

  return {
    group,
    blockers,
  }
}

export const VILLAGE_BOUNDS = {
  minX: -16.8,
  maxX: 16.8,
  minZ: -13.8,
  maxZ: 13.8,
}

