import { parseDeck, type Song } from './deck'
import type { Clock, HttpTransport, KeyValueStorage, RandomSource } from './dependencies'
import { findSnippetUrl } from './snippets'

export type Playback = 'running' | 'paused' | 'ended'

export type Turn =
  | { phase: 'idle' }
  | { phase: 'countdown' }
  | { phase: 'playing'; snippetUrl: string; playback: Playback; take: number }
  | { phase: 'revealed'; card: Card }

export type Card = Pick<Song, 'artist' | 'year' | 'title'>

export type GameDependencies = {
  deckCsv: string
  transport: HttpTransport
  storage: KeyValueStorage
  random: RandomSource
  clock: Clock
}

const COUNTDOWN_MILLISECONDS = 3000

export function createGame(dependencies: GameDependencies): Game {
  return new Game(dependencies)
}

export class Game {
  private currentTurn: Turn = { phase: 'idle' }
  private currentSong: Song | undefined
  private readonly deck: Song[]
  private readonly listeners = new Set<(turn: Turn) => void>()

  constructor(private readonly dependencies: GameDependencies) {
    this.deck = parseDeck(dependencies.deckCsv)
  }

  get turn(): Turn {
    return this.currentTurn
  }

  subscribe(listener: (turn: Turn) => void): () => void {
    this.listeners.add(listener)
    listener(this.currentTurn)
    return () => this.listeners.delete(listener)
  }

  async nextSong(): Promise<void> {
    if (this.currentTurn.phase === 'countdown') return
    this.update({ phase: 'countdown' })
    const song = this.drawSong()
    this.currentSong = song
    const [snippetUrl] = await Promise.all([
      findSnippetUrl(song, this.dependencies.transport, this.dependencies.storage).catch(() => undefined),
      this.dependencies.clock.wait(COUNTDOWN_MILLISECONDS),
    ])
    this.update(snippetUrl ? { phase: 'playing', snippetUrl, playback: 'running', take: 1 } : { phase: 'idle' })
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
    if (this.currentTurn.phase !== 'playing' || !this.currentSong) return
    const { artist, year, title } = this.currentSong
    this.update({ phase: 'revealed', card: { artist, year, title } })
  }

  snippetEnded(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'ended' })
  }

  private drawSong(): Song {
    return this.deck[Math.floor(this.dependencies.random() * this.deck.length)]
  }

  private update(turn: Turn): void {
    this.currentTurn = turn
    for (const listener of this.listeners) listener(turn)
  }
}
