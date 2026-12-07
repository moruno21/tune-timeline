import { parseDeck, type ParsedDeck, type RejectedRow, type Song } from './deck'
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
const IMPORTED_DECK_KEY = 'temazo.importedDeck'

export function createGame(dependencies: GameDependencies): Game {
  return new Game(dependencies)
}

export class Game {
  private currentTurn: Turn = { phase: 'idle' }
  private currentSong: Song | undefined
  private deck: Song[] = []
  private deckRejectedRows: RejectedRow[] = []
  private readonly listeners = new Set<(turn: Turn) => void>()

  constructor(private readonly dependencies: GameDependencies) {
    this.useDeck(parseDeck(dependencies.storage.get(IMPORTED_DECK_KEY) ?? dependencies.deckCsv))
  }

  get rejectedRows(): RejectedRow[] {
    return this.deckRejectedRows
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

  importDeck(deckCsv: string): boolean {
    const parsedDeck = parseDeck(deckCsv)
    if (parsedDeck.songs.length === 0) return false
    this.dependencies.storage.set(IMPORTED_DECK_KEY, deckCsv)
    this.useDeck(parsedDeck)
    this.reshuffle()
    return true
  }

  useDefaultDeck(): void {
    this.dependencies.storage.remove(IMPORTED_DECK_KEY)
    this.useDeck(parseDeck(this.dependencies.deckCsv))
    this.reshuffle()
  }

  snippetEnded(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'ended' })
  }

  private useDeck({ songs, rejectedRows }: ParsedDeck): void {
    this.deck = songs
    this.deckRejectedRows = rejectedRows
  }

  private drawSong(): Song | undefined {
    const [nextId, ...remainingIds] = this.loadDrawOrder()
    if (nextId === undefined) return undefined
    this.saveDrawOrder(remainingIds)
    return this.deck.find((song) => song.spotifyId === nextId)
  }

  private loadDrawOrder(): string[] {
    const stored = parseDrawOrder(this.dependencies.storage.get(DRAW_ORDER_KEY))
    if (!stored) return this.shuffledDeckIds()
    const deckIds = this.deckIds()
    const remaining = stored.remaining.filter((spotifyId) => deckIds.includes(spotifyId))
    const shuffledDeckIds = stored.deck ?? deckIds
    for (const newId of deckIds.filter((spotifyId) => !shuffledDeckIds.includes(spotifyId)))
      remaining.splice(Math.floor(this.dependencies.random() * (remaining.length + 1)), 0, newId)
    return remaining
  }

  private saveDrawOrder(remaining: string[]): void {
    const drawOrder: StoredDrawOrder = { deck: this.deckIds(), remaining }
    this.dependencies.storage.set(DRAW_ORDER_KEY, JSON.stringify(drawOrder))
  }

  private deckIds(): string[] {
    return this.deck.map((song) => song.spotifyId)
  }

  private shuffledDeckIds(): string[] {
    const pool = this.deckIds()
    const shuffled: string[] = []
    while (pool.length > 0) shuffled.push(...pool.splice(Math.floor(this.dependencies.random() * pool.length), 1))
    return shuffled
  }

  private update(turn: Turn): void {
    this.currentTurn = turn
    for (const listener of this.listeners) listener(turn)
  }
}

type StoredDrawOrder = { deck?: string[]; remaining: string[] }

function parseDrawOrder(stored: string | null): StoredDrawOrder | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    if (isSpotifyIdList(parsed)) return { remaining: parsed }
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const { deck, remaining } = parsed as Record<string, unknown>
    return isSpotifyIdList(deck) && isSpotifyIdList(remaining) ? { deck, remaining } : undefined
  } catch {
    return undefined
  }
}

function isSpotifyIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string')
}
