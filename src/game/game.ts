import { CATEGORIES_BY_DIFFICULTY, type Category } from './categories'
import type { Song } from './deck'
import type { Clock, RandomSource } from '../dependencies'
import type { Card, DrawPile } from './draw-pile'
import type { GameSettings } from './game-settings'

export type { Card } from './draw-pile'

export type Playback = 'running' | 'paused' | 'ended'

export type Turn =
  | { phase: 'lobby' }
  | { phase: 'spinning'; category: Category }
  | { phase: 'countdown'; category: Category }
  | { phase: 'playing'; category: Category; snippetUrl: string; playback: Playback; take: number }
  | { phase: 'revealed'; category: Category; card: Card }
  | { phase: 'exhausted' }
  | { phase: 'offline' }

export type GameDependencies = {
  random: RandomSource
  clock: Clock
}

const SPIN_MILLISECONDS = 3000
const COUNTDOWN_MILLISECONDS = 3000

export function startGame(settings: GameSettings, drawPile: DrawPile, dependencies: GameDependencies): Game | undefined {
  if (drawPile.songCount(settings) === 0) return undefined
  const game = new Game(settings, drawPile, dependencies)
  if (!settings.linked) void game.nextSong()
  return game
}

export class Game {
  private currentTurn: Turn = { phase: 'lobby' }
  private currentSong: Song | undefined
  private readonly listeners = new Set<(turn: Turn) => void>()
  private turnsStarted = 0
  private left = false

  constructor(
    readonly settings: GameSettings,
    private readonly drawPile: DrawPile,
    private readonly dependencies: GameDependencies,
  ) {}

  get turn(): Turn {
    return this.currentTurn
  }

  subscribe(listener: (turn: Turn) => void): () => void {
    this.listeners.add(listener)
    listener(this.currentTurn)
    return () => this.listeners.delete(listener)
  }

  async nextSong(): Promise<void> {
    const { phase } = this.currentTurn
    if (phase === 'spinning' || phase === 'countdown' || phase === 'exhausted') return
    await this.startTurn()
  }

  private async startTurn(): Promise<void> {
    if (this.left) return
    if (!this.drawPile.hasNextSong(this.settings)) {
      this.update({ phase: 'exhausted' })
      return
    }
    const turnNumber = ++this.turnsStarted
    const category = this.pickCategory()
    this.update({ phase: 'spinning', category })
    const pendingNext = this.drawPile.takeNext(this.settings)
    await this.dependencies.clock.wait(SPIN_MILLISECONDS)
    if (turnNumber !== this.turnsStarted) return
    this.update({ phase: 'countdown', category })
    const [next] = await Promise.all([pendingNext, this.dependencies.clock.wait(COUNTDOWN_MILLISECONDS)])
    if (turnNumber !== this.turnsStarted) return
    if (!next) {
      this.update({ phase: 'offline' })
      return
    }
    if (next.kind === 'exhausted') {
      this.update({ phase: 'exhausted' })
      return
    }
    this.currentSong = next.song
    this.update({ phase: 'playing', category, snippetUrl: next.snippetUrl, playback: 'running', take: 1 })
  }

  private pickCategory(): Category {
    const categories = CATEGORIES_BY_DIFFICULTY[this.settings.difficulty]
    return categories[Math.floor(this.dependencies.random() * categories.length)]
  }

  pause(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'paused' })
  }

  resume(): void {
    if (this.currentTurn.phase !== 'playing' || this.currentTurn.playback !== 'paused') return
    this.update({ ...this.currentTurn, playback: 'running' })
  }

  replay(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'running', take: this.currentTurn.take + 1 })
  }

  reveal(): void {
    if (this.left || this.currentTurn.phase !== 'playing' || !this.currentSong) return
    const { id, artist, year, title } = this.currentSong
    this.drawPile.markDrawn(id, this.settings)
    this.update({ phase: 'revealed', category: this.currentTurn.category, card: { artist, year, title } })
    this.drawPile.prepareNext(this.settings)
  }

  leave(): void {
    this.left = true
    this.turnsStarted++
  }

  async reshuffle(): Promise<void> {
    if (this.left || this.currentTurn.phase !== 'exhausted') return
    this.drawPile.reshuffle(this.settings)
    await this.startTurn()
  }

  snippetEnded(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'ended' })
  }

  private update(turn: Turn): void {
    if (this.left) return
    this.currentTurn = turn
    for (const listener of this.listeners) listener(turn)
  }
}
