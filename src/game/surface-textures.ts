import * as THREE from 'three'

export type SurfaceKind = 'soil' | 'path' | 'forest' | 'paving' | 'stone' | 'bark' | 'canopy' | 'slate' | 'bone' | 'blood' | 'clay' | 'iron' | 'leather' | 'hide' | 'cloth'
export type SurfaceMaps = { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap?: THREE.Texture }

const SIZE = 128
const TAU = Math.PI * 2
const cache = new Map<string, SurfaceMaps>()
const textureLoader = new THREE.TextureLoader()

const ASSET_SURFACES: Partial<Record<SurfaceKind, string>> = {
  forest: 'forest',
  paving: 'path',
  stone: 'stone',
  slate: 'monastery-stone-floor',
}

function loadAssetTexture(name: string, mapType: 'albedo' | 'normal' | 'roughness', color: boolean, repeatX: number, repeatY: number): THREE.Texture {
  const texture = textureLoader.load(`${import.meta.env.BASE_URL}assets/textures/cendreval/${name}-${mapType}.jpg`)
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeatX, repeatY)
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  return texture
}

function wrappedDistance(value: number): number {
  const local = value - Math.floor(value)
  return Math.min(local, 1 - local)
}

function periodicNoise(u: number, v: number, period: number): number {
  const x = u * period
  const y = v * period
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = (x - x0) ** 2 * (3 - 2 * (x - x0))
  const fy = (y - y0) ** 2 * (3 - 2 * (y - y0))
  const hash = (ix: number, iy: number): number => {
    const wrappedX = (ix % period + period) % period
    const wrappedY = (iy % period + period) % period
    const value = Math.sin(wrappedX * 127.1 + wrappedY * 311.7 + 19.19) * 43758.5453
    return value - Math.floor(value)
  }
  const top = hash(x0, y0) * (1 - fx) + hash(x0 + 1, y0) * fx
  const bottom = hash(x0, y0 + 1) * (1 - fx) + hash(x0 + 1, y0 + 1) * fx
  return top * (1 - fy) + bottom * fy
}

function heightAt(kind: SurfaceKind, u: number, v: number): number {
  const broad = (periodicNoise(u, v, 9) - 0.5) * 0.75
    + (periodicNoise(u, v, 31) - 0.5) * 0.25
  if (kind === 'bark') return 0.5 + broad * 0.08 + Math.sin(TAU * (u * 13 + Math.sin(TAU * v * 2) * 0.08)) * 0.16
  if (kind === 'stone' || kind === 'slate') {
    const rows = kind === 'slate' ? 8 : 5
    const columns = kind === 'slate' ? 8 : 6
    const row = Math.floor(v * rows)
    const shiftedU = (u * columns + (row % 2) * 0.5) % 1
    const joint = Math.min(wrappedDistance(v * rows), wrappedDistance(shiftedU))
    return 0.48 + broad * 0.1 + (joint < (kind === 'slate' ? 0.035 : 0.025) ? -0.24 : 0.08)
  }
  if (kind === 'canopy') return 0.52 + broad * 0.32 + (periodicNoise(u, v, 17) - 0.5) * 0.16
  if (kind === 'path') return 0.5 + broad * 0.26 + (periodicNoise(u, v, 64) - 0.5) * 0.08
  if (kind === 'iron') return 0.5 + broad * 0.04 + Math.sin(TAU * (u * 21 + v * 0.35)) * 0.025
  if (kind === 'cloth') return 0.5 + broad * 0.12 + Math.sin(TAU * (u * 32 + v * 0.2)) * 0.035
  if (kind === 'blood') return 0.48 + broad * 0.42 + (periodicNoise(u, v, 11) - 0.5) * 0.18
  if (kind === 'hide') return 0.5 + broad * 0.24 + (periodicNoise(u, v, 23) - 0.5) * 0.14
  return 0.5 + broad * (kind === 'bone' ? 0.13 : 0.2)
}

function albedoAt(kind: SurfaceKind, u: number, v: number, height: number): [number, number, number] {
  const fine = (periodicNoise(u, v, 48) - 0.5) * 14 + (periodicNoise(u, v, 93) - 0.5) * 6
  const variation = height * 34 + fine
  const palettes: Record<SurfaceKind, [number, number, number]> = {
    soil: [84, 77, 62],
    path: [127, 110, 87],
    forest: [81, 75, 64],
    paving: [110, 104, 96],
    stone: [120, 113, 102],
    bark: [101, 76, 54],
    canopy: [53, 63, 48],
    slate: [98, 94, 86],
    bone: [153, 145, 128],
    blood: [56, 19, 18],
    clay: [111, 75, 55],
    iron: [108, 104, 97],
    leather: [83, 53, 37],
    hide: [92, 80, 67],
    cloth: [116, 108, 94],
  }
  const base = palettes[kind]
  let color: [number, number, number] = [base[0] + variation, base[1] + variation, base[2] + variation]

  if (kind === 'stone' || kind === 'slate') {
    const rows = kind === 'slate' ? 8 : 5
    const columns = kind === 'slate' ? 8 : 6
    const row = Math.floor(v * rows)
    const shiftedU = (u * columns + (row % 2) * 0.5) % 1
    const mortar = Math.min(wrappedDistance(v * rows), wrappedDistance(shiftedU)) < (kind === 'slate' ? 0.035 : 0.025)
    if (mortar) color = [color[0] * 0.55, color[1] * 0.55, color[2] * 0.55]
  }
  if (kind === 'soil' || kind === 'canopy') {
    const moss = Math.sin(TAU * (u * 4 - v * 3)) + Math.sin(TAU * (u * 2 + v * 5)) * 0.6
    if (moss > 0.9) color = [color[0] * 0.78, color[1] * 1.12, color[2] * 0.78]
  }
  if (kind === 'bark') {
    const groove = Math.sin(TAU * (u * 13 + Math.sin(TAU * v * 2) * 0.08))
    if (groove > 0.78) color = [color[0] * 0.6, color[1] * 0.6, color[2] * 0.6]
  }
  if (kind === 'blood') {
    const clot = periodicNoise(u, v, 7) + periodicNoise(u, v, 19) * 0.35
    color = clot > 0.58 ? [76 + fine * 0.7, 18 + fine * 0.2, 16 + fine * 0.15] : [35 + fine * 0.25, 9, 10]
  }
  if (kind === 'iron') {
    const scratch = Math.sin(TAU * (u * 21 + v * 0.35))
    if (scratch > 0.94) color = [color[0] * 1.25, color[1] * 1.25, color[2] * 1.25]
  }
  if (kind === 'hide' || kind === 'leather') {
    const pore = periodicNoise(u, v, 43)
    const scale = pore > 0.82 ? 0.72 : 1
    color = [color[0] * scale, color[1] * scale, color[2] * scale]
  }
  return color.map(channel => Math.max(0, Math.min(255, channel))) as [number, number, number]
}

function makeTexture(data: Uint8Array, color: boolean): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.unpackAlignment = 1
  texture.needsUpdate = true
  return texture
}

/** Small deterministic, tileable surface maps shared by all zones for Android-friendly materials. */
export function getSurfaceMaps(kind: SurfaceKind, repeatX = 1, repeatY = 1): SurfaceMaps {
  const key = `${kind}:${repeatX}:${repeatY}`
  const cached = cache.get(key)
  if (cached) return cached

  const assetName = ASSET_SURFACES[kind]
  if (assetName) {
    const result: SurfaceMaps = {
      map: loadAssetTexture(assetName, 'albedo', true, repeatX, repeatY),
      normalMap: loadAssetTexture(assetName, 'normal', false, repeatX, repeatY),
      roughnessMap: loadAssetTexture(assetName, 'roughness', false, repeatX, repeatY),
    }
    cache.set(key, result)
    return result
  }

  const albedo = new Uint8Array(SIZE * SIZE * 4)
  const normal = new Uint8Array(SIZE * SIZE * 4)
  const heights = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) {
    const u = x / SIZE
    const v = y / SIZE
    const height = heightAt(kind, u, v)
    heights[y * SIZE + x] = height
    const color = albedoAt(kind, u, v, height)
    const index = (y * SIZE + x) * 4
    albedo[index] = color[0]
    albedo[index + 1] = color[1]
    albedo[index + 2] = color[2]
    albedo[index + 3] = 255
  }

  const strength = kind === 'bark' || kind === 'stone' || kind === 'slate' ? 14 : kind === 'path' ? 15 : 10
  for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) {
    const left = heights[y * SIZE + (x + SIZE - 1) % SIZE]
    const right = heights[y * SIZE + (x + 1) % SIZE]
    const up = heights[((y + SIZE - 1) % SIZE) * SIZE + x]
    const down = heights[((y + 1) % SIZE) * SIZE + x]
    const nx = -(right - left) * strength
    const ny = -(down - up) * strength
    const length = Math.hypot(nx, ny, 1)
    const index = (y * SIZE + x) * 4
    normal[index] = ((nx / length) * 0.5 + 0.5) * 255
    normal[index + 1] = ((ny / length) * 0.5 + 0.5) * 255
    normal[index + 2] = ((1 / length) * 0.5 + 0.5) * 255
    normal[index + 3] = 255
  }

  const map = makeTexture(albedo, true)
  const normalMap = makeTexture(normal, false)
  map.repeat.set(repeatX, repeatY)
  normalMap.repeat.set(repeatX, repeatY)
  const result = { map, normalMap }
  cache.set(key, result)
  return result
}
