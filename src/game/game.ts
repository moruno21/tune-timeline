import { CATEGORIES_BY_DIFFICULTY, type Category, type Difficulty } from './categories'
import { parseDeck, type ParsedDeck, type RejectedRow, type Song } from './deck'
import type { Clock, HttpTransport, KeyValueStorage, RandomSource } from './dependencies'
import { findSnippetUrl } from './snippets'

export type Playback = 'running' | 'paused' | 'ended'

export type Turn =
  | { phase: 'idle' }
  | { phase: 'spinning'; category: Category }
  | { phase: 'countdown'; category: Category }
  | { phase: 'playing'; category: Category; snippetUrl: string; playback: Playback; take: number }
  | { phase: 'revealed'; category: Category; card: Card }
  | { phase: 'exhausted' }
  | { phase: 'offline' }

export type Card = Pick<Song, 'artist' | 'year' | 'title'>

type Upcoming = { kind: 'song'; song: Song; snippetUrl: string } | { kind: 'exhausted' }

export type GameDependencies = {
  deckCsv: string
  transport: HttpTransport
  storage: KeyValueStorage
  random: RandomSource
  clock: Clock
}

const SPIN_MILLISECONDS = 3000
const COUNTDOWN_MILLISECONDS = 3000
const DRAW_ORDER_KEY = 'temazo.songDrawOrder'
const IMPORTED_DECK_KEY = 'temazo.importedDeck'
const SILENT_SONGS_KEY = 'temazo.silentSongIds'
const LEGACY_SPOTIFY_ID_KEYS = ['temazo.drawOrder', 'temazo.silentSongs']
const DIFFICULTY_KEY = 'temazo.difficulty'

export function createGame(dependencies: GameDependencies): Game {
  return new Game(dependencies)
}

export class Game {
  private currentTurn: Turn = { phase: 'idle' }
  private currentSong: Song | undefined
  private deck: Song[] = []
  private deckRejectedRows: RejectedRow[] = []
  private readonly listeners = new Set<(turn: Turn) => void>()
  private upcoming: Promise<Upcoming | undefined> | undefined

  constructor(private readonly dependencies: GameDependencies) {
    for (const legacyKey of LEGACY_SPOTIFY_ID_KEYS) dependencies.storage.remove(legacyKey)
    this.useDeck(parseDeck(dependencies.storage.get(IMPORTED_DECK_KEY) ?? dependencies.deckCsv))
    this.prefetch()
  }

  get rejectedRows(): RejectedRow[] {
    return this.deckRejectedRows
  }

  get turn(): Turn {
    return this.currentTurn
  }

  get difficulty(): Difficulty {
    const stored = this.dependencies.storage.get(DIFFICULTY_KEY)
    return stored === 'experts' ? 'experts' : 'beginners'
  }

  setDifficulty(difficulty: Difficulty): void {
    this.dependencies.storage.set(DIFFICULTY_KEY, difficulty)
  }

  get silentSongs(): Card[] {
    return this.loadSilentIds().flatMap((songId) => {
      const song = this.deck.find((candidate) => candidate.id === songId)
      return song ? [{ artist: song.artist, year: song.year, title: song.title }] : []
    })
  }

  subscribe(listener: (turn: Turn) => void): () => void {
    this.listeners.add(listener)
    listener(this.currentTurn)
    return () => this.listeners.delete(listener)
  }

  async nextSong(): Promise<void> {
    const { phase } = this.currentTurn
    if (phase === 'spinning' || phase === 'countdown' || phase === 'exhausted') return
    if (this.loadDrawOrder().length === 0) {
      this.update({ phase: 'exhausted' })
      return
    }
    const category = this.pickCategory()
    this.update({ phase: 'spinning', category })
    const pendingUpcoming = this.upcoming ?? this.prefetch()
    this.upcoming = undefined
    await this.dependencies.clock.wait(SPIN_MILLISECONDS)
    this.update({ phase: 'countdown', category })
    const [upcoming] = await Promise.all([pendingUpcoming, this.dependencies.clock.wait(COUNTDOWN_MILLISECONDS)])
    if (!upcoming) {
      this.update({ phase: 'offline' })
      return
    }
    if (upcoming.kind === 'exhausted') {
      this.update({ phase: 'exhausted' })
      return
    }
    this.saveDrawOrder(this.loadDrawOrder().filter((songId) => songId !== upcoming.song.id))
    this.currentSong = upcoming.song
    this.update({ phase: 'playing', category, snippetUrl: upcoming.snippetUrl, playback: 'running', take: 1 })
  }

  private pickCategory(): Category {
    const categories = CATEGORIES_BY_DIFFICULTY[this.difficulty]
    return categories[Math.floor(this.dependencies.random() * categories.length)]
  }

  private prefetch(): Promise<Upcoming | undefined> {
    const upcoming = this.resolveUpcoming().catch(() => undefined)
    this.upcoming = upcoming
    void upcoming.then((resolved) => {
      if (!resolved && this.upcoming === upcoming) this.upcoming = undefined
    })
    return upcoming
  }

  private async resolveUpcoming(): Promise<Upcoming> {
    for (;;) {
      const song = this.peekSong()
      if (!song) return { kind: 'exhausted' }
      const snippetUrl = await findSnippetUrl(song, this.dependencies.transport, this.dependencies.storage)
      if (snippetUrl) return { kind: 'song', song, snippetUrl }
      this.markSilent(song)
    }
  }

  private markSilent(song: Song): void {
    const silentIds = this.loadSilentIds()
    if (!silentIds.includes(song.id)) silentIds.push(song.id)
    this.dependencies.storage.set(SILENT_SONGS_KEY, JSON.stringify(silentIds))
  }

  private loadSilentIds(): string[] {
    return parseIds(this.dependencies.storage.get(SILENT_SONGS_KEY)) ?? []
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
    this.update({ phase: 'revealed', category: this.currentTurn.category, card: { artist, year, title } })
    this.prefetch()
  }

  reshuffle(): void {
    this.saveDrawOrder(this.shuffledDeckIds())
    this.prefetch()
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

  private peekSong(): Song | undefined {
    const [nextId] = this.loadDrawOrder()
    return this.deck.find((song) => song.id === nextId)
  }

  private loadDrawOrder(): string[] {
    const stored = parseDrawOrder(this.dependencies.storage.get(DRAW_ORDER_KEY))
    if (!stored) {
      const shuffledIds = this.shuffledDeckIds()
      this.saveDrawOrder(shuffledIds)
      return shuffledIds
    }
    const deckIds = this.deckIds()
    const remaining = stored.remaining.filter((songId) => deckIds.includes(songId))
    const shuffledDeckIds = stored.deck
    const newIds = deckIds.filter((songId) => !shuffledDeckIds.includes(songId))
    for (const newId of newIds)
      remaining.splice(Math.floor(this.dependencies.random() * (remaining.length + 1)), 0, newId)
    if (newIds.length > 0) this.saveDrawOrder(remaining)
    const silentIds = this.loadSilentIds()
    return remaining.filter((songId) => !silentIds.includes(songId))
  }

  private saveDrawOrder(remaining: string[]): void {
    const drawOrder: StoredDrawOrder = { deck: this.deckIds(), remaining }
    this.dependencies.storage.set(DRAW_ORDER_KEY, JSON.stringify(drawOrder))
  }

  private deckIds(): string[] {
    return this.deck.map((song) => song.id)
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

type StoredDrawOrder = { deck: string[]; remaining: string[] }

function parseDrawOrder(stored: string | null): StoredDrawOrder | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const { deck, remaining } = parsed as Record<string, unknown>
    return isSongIdList(deck) && isSongIdList(remaining) ? { deck, remaining } : undefined
  } catch {
    return undefined
  }
}

function parseIds(stored: string | null): string[] | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    return isSongIdList(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function isSongIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string')
}
