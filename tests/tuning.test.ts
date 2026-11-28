import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { FollowCamera } from '../src/game/camera'

describe('Cendreval fixed isometric camera', () => {
  it('uses orthographic projection and fits a landscape viewport', () => {
    const camera = new FollowCamera()
    expect(camera.camera).toBeInstanceOf(THREE.OrthographicCamera)
    camera.reset(new THREE.Vector3(0, 0, 0))
    camera.update(new THREE.Vector3(0, 0, 0), 1 / 60, false, false, 16 / 9)
    const landscapeWidth = camera.camera.right - camera.camera.left
    const height = camera.camera.top - camera.camera.bottom
    expect(landscapeWidth).toBeCloseTo(height * (16 / 9))
    camera.update(new THREE.Vector3(0, 0, 0), 1 / 60, false, false, 4 / 3)
    expect(camera.camera.right - camera.camera.left).toBeLessThan(landscapeWidth)
  })
})
