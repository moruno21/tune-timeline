import { parseDeck, type Song } from './deck'
import type { Clock, HttpTransport, KeyValueStorage, RandomSource } from './dependencies'
import { findSnippetUrl } from './snippets'

export type Turn = { phase: 'idle' } | { phase: 'countdown' } | { phase: 'playing'; snippetUrl: string }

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
    this.update({ phase: 'countdown' })
    const song = this.drawSong()
    const [snippetUrl] = await Promise.all([
      findSnippetUrl(song, this.dependencies.transport).catch(() => undefined),
      this.dependencies.clock.wait(COUNTDOWN_MILLISECONDS),
    ])
    this.update(snippetUrl ? { phase: 'playing', snippetUrl } : { phase: 'idle' })
  }

  private drawSong(): Song {
    return this.deck[Math.floor(this.dependencies.random() * this.deck.length)]
  }

  private update(turn: Turn): void {
    this.currentTurn = turn
    for (const listener of this.listeners) listener(turn)
  }
}
