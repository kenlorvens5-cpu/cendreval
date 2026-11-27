import * as THREE from 'three'
import { CONFIG } from './config'

/** Stable isometric follow camera for a 3D arena viewed from above. */
export class FollowCamera {
  readonly camera = new THREE.OrthographicCamera(-9, 9, 9, -9, 0.1, 120)
  private readonly focus = new THREE.Vector3()
  private shake = 0
  private readonly offset = new THREE.Vector3(14, 18, 14)

  addShake(amount: number): void {
    this.shake = Math.min(1.1, this.shake + amount)
  }

  reset(target: THREE.Vector3): void {
    this.focus.copy(target)
    this.shake = 0
    this.update(target, 1, true, false)
  }

  update(target: THREE.Vector3, frameSeconds: number, snap = false, reducedMotion = false, aspect = 1): void {
    const halfHeight = Math.max(8.5, CONFIG.camera.distance * 1.55)
    this.camera.top = halfHeight
    this.camera.bottom = -halfHeight
    this.camera.left = -halfHeight * Math.max(0.55, aspect)
    this.camera.right = halfHeight * Math.max(0.55, aspect)
    this.camera.updateProjectionMatrix()
    if (snap) this.focus.copy(target)
    else this.focus.lerp(target, 1 - Math.exp(-CONFIG.camera.follow * frameSeconds))
    this.camera.position.copy(this.focus).add(this.offset)
    this.camera.lookAt(this.focus.x, 0, this.focus.z)
    if (this.shake > 0 && !reducedMotion) {
      const amount = this.shake * this.shake * 0.18
      this.camera.position.x += (Math.random() - 0.5) * amount
      this.camera.position.y += (Math.random() - 0.5) * amount
      this.camera.position.z += (Math.random() - 0.5) * amount
    }
    this.shake = Math.max(0, this.shake - frameSeconds * 2.8)
  }
}
