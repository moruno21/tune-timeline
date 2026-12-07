import { parseDeck, type RejectedRow, type Song } from './deck'
import type { Clock, HttpTransport, KeyValueStorage, RandomSource } from './dependencies'
import { findSnippetUrl } from './snippets'

export type Playback = 'running' | 'paused' | 'ended'

export type Turn =
  | { phase: 'idle' }
  | { phase: 'countdown' }
  | { phase: 'playing'; snippetUrl: string; playback: Playback; take: number }
  | { phase: 'revealed'; card: Card }
  | { phase: 'exhausted' }

export type Card = Pick<Song, 'artist' | 'year' | 'title'>

export type GameDependencies = {
  deckCsv: string
  transport: HttpTransport
  storage: KeyValueStorage
  random: RandomSource
  clock: Clock
}

const COUNTDOWN_MILLISECONDS = 3000
const DRAW_ORDER_KEY = 'temazo.drawOrder'

export function createGame(dependencies: GameDependencies): Game {
  return new Game(dependencies)
}

export class Game {
  private currentTurn: Turn = { phase: 'idle' }
  private currentSong: Song | undefined
  private readonly deck: Song[]
  readonly rejectedRows: RejectedRow[]
  private readonly listeners = new Set<(turn: Turn) => void>()

  constructor(private readonly dependencies: GameDependencies) {
    const { songs, rejectedRows } = parseDeck(dependencies.deckCsv)
    this.deck = songs
    this.rejectedRows = rejectedRows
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
    if (this.currentTurn.phase === 'countdown' || this.currentTurn.phase === 'exhausted') return
    const song = this.drawSong()
    if (!song) {
      this.update({ phase: 'exhausted' })
      return
    }
    this.update({ phase: 'countdown' })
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

  reshuffle(): void {
    this.saveDrawOrder(this.shuffledDeckIds())
    if (this.currentTurn.phase === 'exhausted') this.update({ phase: 'idle' })
  }

  snippetEnded(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'ended' })
  }

  private drawSong(): Song | undefined {
    const [nextId, ...remainingIds] = this.loadDrawOrder()
    if (nextId === undefined) return undefined
    this.saveDrawOrder(remainingIds)
    return this.deck.find((song) => song.spotifyId === nextId)
  }

  private loadDrawOrder(): string[] {
    const stored = this.dependencies.storage.get(DRAW_ORDER_KEY)
    const storedIds = parseDrawOrder(stored)
    if (!storedIds) return this.shuffledDeckIds()
    return storedIds.filter((spotifyId) => this.deck.some((song) => song.spotifyId === spotifyId))
  }

  private saveDrawOrder(spotifyIds: string[]): void {
    this.dependencies.storage.set(DRAW_ORDER_KEY, JSON.stringify(spotifyIds))
  }

  private shuffledDeckIds(): string[] {
    const pool = this.deck.map((song) => song.spotifyId)
    const shuffled: string[] = []
    while (pool.length > 0) shuffled.push(...pool.splice(Math.floor(this.dependencies.random() * pool.length), 1))
    return shuffled
  }

  private update(turn: Turn): void {
    this.currentTurn = turn
    for (const listener of this.listeners) listener(turn)
  }
}

function parseDrawOrder(stored: string | null): string[] | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    return Array.isArray(parsed) && parsed.every((id) => typeof id === 'string') ? parsed : undefined
  } catch {
    return undefined
  }
}
