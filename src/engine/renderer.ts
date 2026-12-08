import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { Quality } from './save'

type Preset = { pixelRatio: number; shadows: boolean; shadowMap: number; shadowType: THREE.ShadowMapType; bloom: boolean; antialias: boolean }
export const QUALITY_PRESETS: Record<Quality, Preset> = {
  low: { pixelRatio: 1, shadows: false, shadowMap: 512, shadowType: THREE.BasicShadowMap, bloom: false, antialias: false },
  medium: { pixelRatio: 1.5, shadows: true, shadowMap: 1024, shadowType: THREE.BasicShadowMap, bloom: false, antialias: false },
  high: { pixelRatio: 2, shadows: true, shadowMap: 2048, shadowType: THREE.PCFSoftShadowMap, bloom: true, antialias: true },
}

export function suggestQuality(): Quality {
  const coarse = matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency ?? 4
  return coarse || cores <= 4 ? 'medium' : 'high'
}

/** Renderer for both the starter's perspective view and Cendreval's fixed orthographic view. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer
  private composer?: EffectComposer
  private bloom?: UnrealBloomPass
  private preset: Preset
  private scene?: THREE.Scene
  private camera?: THREE.Camera

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality) {
    this.preset = QUALITY_PRESETS[quality]
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: this.preset.antialias, powerPreference: 'high-performance' })
    this.gl.outputColorSpace = THREE.SRGBColorSpace
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = 1.18
    this.gl.shadowMap.type = this.preset.shadowType
    this.applyQuality(quality)
    window.addEventListener('resize', () => this.resize())
  }

  get shadowMapSize(): number { return this.preset.shadowMap }

  applyQuality(quality: Quality): void {
    this.preset = QUALITY_PRESETS[quality]
    this.gl.shadowMap.enabled = this.preset.shadows
    this.gl.shadowMap.type = this.preset.shadowType
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.preset.pixelRatio))
    this.bloom?.dispose()
    this.composer?.dispose()
    this.composer = undefined
    this.bloom = undefined
    this.resize()
  }

  private ensureComposer(scene: THREE.Scene, camera: THREE.Camera): EffectComposer | undefined {
    if (!this.preset.bloom) return undefined
    if (this.composer && this.scene === scene && this.camera === camera) return this.composer
    this.scene = scene
    this.camera = camera
    const size = this.gl.getSize(new THREE.Vector2())
    this.composer = new EffectComposer(this.gl)
    this.composer.addPass(new RenderPass(scene, camera))
    this.bloom = new UnrealBloomPass(size, 0.45, 0.3, 1.6)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.composer.setSize(size.x, size.y)
    return this.composer
  }

  private syncCamera(camera: THREE.Camera, width: number, height: number): void {
    const aspect = width / Math.max(1, height)
    if (camera instanceof THREE.PerspectiveCamera) {
      if (Math.abs(camera.aspect - aspect) > 1e-3) camera.aspect = aspect
      camera.updateProjectionMatrix()
      return
    }
    if (camera instanceof THREE.OrthographicCamera) {
      const halfHeight = (camera.top - camera.bottom) / 2
      const centerX = (camera.left + camera.right) / 2
      const centerY = (camera.top + camera.bottom) / 2
      const halfWidth = halfHeight * aspect
      camera.left = centerX - halfWidth
      camera.right = centerX + halfWidth
      camera.top = centerY + halfHeight
      camera.bottom = centerY - halfHeight
      camera.updateProjectionMatrix()
    }
  }

  resize(): void {
    const width = this.canvas.clientWidth || window.innerWidth
    const height = this.canvas.clientHeight || window.innerHeight
    this.gl.setSize(width, height, false)
    this.composer?.setSize(width, height)
    if (this.camera) this.syncCamera(this.camera, width, height)
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const width = this.canvas.clientWidth || window.innerWidth
    const height = this.canvas.clientHeight || window.innerHeight
    this.syncCamera(camera, width, height)
    const composer = this.ensureComposer(scene, camera)
    if (composer) composer.render()
    else this.gl.render(scene, camera)
  }

  /** Capture a small portrait through the existing WebGL context; called only when a note appears. */
  captureObjectPortrait(object: THREE.Object3D, requestedSize = 96): Uint8ClampedArray | null {
    const size = Math.max(32, Math.floor(requestedSize))
    const portraitScene = new THREE.Scene()
    portraitScene.background = new THREE.Color('#100d0b')
    portraitScene.add(new THREE.AmbientLight('#b8a995', 1.25))
    const key = new THREE.DirectionalLight('#e4cba8', 2.1)
    key.position.set(-2.5, 4, -3.5)
    portraitScene.add(key)

    const portraitObject = object.clone(true)
    portraitObject.position.set(0, 0, 0)
    portraitObject.rotation.set(0, 0, 0)
    portraitObject.scale.setScalar(1)
    portraitScene.add(portraitObject)

    const camera = new THREE.OrthographicCamera(-1.25, 1.25, 1.25, -1.25, 0.1, 20)
    camera.position.set(2.3, 2.45, -4)
    camera.lookAt(0, 1.22, 0)

    const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, stencilBuffer: false })
    target.texture.colorSpace = THREE.SRGBColorSpace
    const previousTarget = this.gl.getRenderTarget()
    const previousClearColor = this.gl.getClearColor(new THREE.Color()).clone()
    const previousClearAlpha = this.gl.getClearAlpha()
    try {
      this.gl.setRenderTarget(target)
      this.gl.setClearColor('#100d0b', 1)
      this.gl.clear(true, true, true)
      this.gl.render(portraitScene, camera)
      const raw = new Uint8Array(size * size * 4)
      this.gl.readRenderTargetPixels(target, 0, 0, size, size, raw)
      const pixels = new Uint8ClampedArray(raw.length)
      const stride = size * 4
      for (let y = 0; y < size; y += 1) {
        const sourceOffset = (size - 1 - y) * stride
        pixels.set(raw.subarray(sourceOffset, sourceOffset + stride), y * stride)
      }
      return pixels
    } catch {
      return null
    } finally {
      this.gl.setRenderTarget(previousTarget)
      this.gl.setClearColor(previousClearColor, previousClearAlpha)
      target.dispose()
    }
  }
}
