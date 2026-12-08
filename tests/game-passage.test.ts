import { describe, expect, it } from 'vitest'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { Game } from '../src/game/game'
import { defeatEnemy } from '../src/game/rules'
import { buildZoneBlockout, type PlaceholderEnemySpawn } from '../src/game/zone-blockout'

describe('village-to-woods passage', () => {
  it('stays closed until every village beast is defeated, then allows entry', () => {
    const renderer = { canvas: {} as HTMLCanvasElement } as unknown as Renderer
    const input = { endFrame: () => undefined } as unknown as Input
    const game = new Game(renderer, input)
    game.start()

    const village = buildZoneBlockout('village')
    const exit = village.exits.find(candidate => candidate.destination === 'woods')!
    const beasts = village.enemies.filter(enemy => enemy.kind === 'beast')
    game.player.position.copy(exit.position)

    expect(game.interactionPrompt).toContain('Vaincre toutes les bêtes')
    game.interact()
    expect(game.state.zone).toBe('village')

    for (const beast of beasts) game.state = defeatEnemy(game.state, beast.id)

    expect(game.interactionPrompt).toBe('Suivre les traces vers les bois')
    game.interact()
    expect(game.state.zone).toBe('woods')
  })

  it('spawns groups on exploration, keeps defeated waves cleared after respawn, and gates the woods until the last beast', () => {
    const renderer = { canvas: {} as HTMLCanvasElement } as unknown as Renderer
    const move = { x: 0, y: 0 }
    const input = { move, consume: () => false, endFrame: () => undefined } as unknown as Input
    const game = new Game(renderer, input)
    game.start()

    const village = buildZoneBlockout('village')
    const waves = Array.from({ length: 6 }, (_, wave) => village.enemies.filter(enemy => enemy.wave === wave))
    const rootVisible = (enemy: PlaceholderEnemySpawn) => game.scene.getObjectByName(enemy.id)?.visible === true
    const visibleWave = (wave: number) => waves[wave]!.every(rootVisible)
    const visibleCount = (wave: number) => waves[wave]!.filter(rootVisible).length
    const markDefeated = (enemy: PlaceholderEnemySpawn) => {
      game.state = defeatEnemy(game.state, enemy.id)
      game.scene.getObjectByName(enemy.id)!.visible = false
    }

    expect(visibleWave(0)).toBe(false)
    const hiddenEnemy = waves[1]![0]!
    game.player.position.copy(hiddenEnemy.position)
    game.step(1 / 60)
    expect(game.state.nearbyEnemies).toBe(0)
    game.handleCombatAction({ action: 'attack', at: performance.now() })
    expect(game.currentStatusMessage).toBe('')
    expect(game.state.defeatedEnemyIds).not.toContain(hiddenEnemy.id)

    game.player.position.copy(village.entry)
    move.x = 1
    game.step(0.25)
    expect(visibleWave(0)).toBe(true)
    expect(waves.slice(1).flat().every(enemy => !rootVisible(enemy))).toBe(true)

    for (let wave = 0; wave < 5; wave += 1) {
      const members = waves[wave]!
      for (const beast of members.slice(0, -1)) markDefeated(beast)
      game.step(1 / 60)
      expect(visibleCount(wave)).toBe(1)
      expect(visibleWave(wave + 1)).toBe(false)

      markDefeated(members.at(-1)!)
      game.step(1 / 60)
      expect(visibleWave(wave)).toBe(false)
      expect(visibleWave(wave + 1)).toBe(true)

      if (wave === 0) {
        game.state = { ...game.state, health: 1 }
        const runtime = game as unknown as { receiveDamage: (amount: number, source: 'enemy' | 'priest') => void }
        runtime.receiveDamage(1, 'enemy')
        expect(game.state.respawnCount).toBe(1)
        expect(visibleWave(0)).toBe(false)
        expect(visibleWave(1)).toBe(true)
        // Laisse passer l'arrêt sur image (hitstop) déclenché par la blessure avant la vague suivante.
        game.step(0.1)
      }
    }

    const exit = village.exits.find(candidate => candidate.destination === 'woods')!
    game.player.position.copy(exit.position)
    move.x = 0
    game.step(1 / 60)
    expect(game.interactionPrompt).toContain('Vaincre toutes les bêtes')
    game.interact()
    expect(game.state.zone).toBe('village')

    const finalWave = waves[5]!
    for (const beast of finalWave.slice(0, -1)) markDefeated(beast)
    game.step(1 / 60)
    expect(visibleCount(5)).toBe(1)
    expect(game.interactionPrompt).toContain('Vaincre toutes les bêtes')
    markDefeated(finalWave.at(-1)!)
    game.step(1 / 60)
    expect(game.interactionPrompt).toBe('Suivre les traces vers les bois')
    game.interact()
    expect(game.state.zone).toBe('woods')
  })
})
