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

const COUNTDOWN_MILLISECONDS = 3000
const DRAW_ORDER_KEY = 'temazo.drawOrder'
const SILENT_SONGS_KEY = 'temazo.silentSongs'

export function createGame(dependencies: GameDependencies): Game {
  return new Game(dependencies)
}

export class Game {
  private currentTurn: Turn = { phase: 'idle' }
  private currentSong: Song | undefined
  private readonly deck: Song[]
  readonly rejectedRows: RejectedRow[]
  private readonly listeners = new Set<(turn: Turn) => void>()
  private upcoming: Promise<Upcoming | undefined> | undefined

  constructor(private readonly dependencies: GameDependencies) {
    const { songs, rejectedRows } = parseDeck(dependencies.deckCsv)
    this.deck = songs
    this.rejectedRows = rejectedRows
    this.prefetch()
  }

  get turn(): Turn {
    return this.currentTurn
  }

  get silentSongs(): Card[] {
    return this.loadSilentIds().flatMap((spotifyId) => {
      const song = this.deck.find((candidate) => candidate.spotifyId === spotifyId)
      return song ? [{ artist: song.artist, year: song.year, title: song.title }] : []
    })
  }

  subscribe(listener: (turn: Turn) => void): () => void {
    this.listeners.add(listener)
    listener(this.currentTurn)
    return () => this.listeners.delete(listener)
  }

  async nextSong(): Promise<void> {
    if (this.currentTurn.phase === 'countdown' || this.currentTurn.phase === 'exhausted') return
    if (this.loadDrawOrder().length === 0) {
      this.update({ phase: 'exhausted' })
      return
    }
    this.update({ phase: 'countdown' })
    const pendingUpcoming = this.upcoming ?? this.prefetch()
    this.upcoming = undefined
    const [upcoming] = await Promise.all([pendingUpcoming, this.dependencies.clock.wait(COUNTDOWN_MILLISECONDS)])
    if (!upcoming) {
      this.update({ phase: 'offline' })
      return
    }
    if (upcoming.kind === 'exhausted') {
      this.update({ phase: 'exhausted' })
      return
    }
    this.saveDrawOrder(this.loadDrawOrder().filter((spotifyId) => spotifyId !== upcoming.song.spotifyId))
    this.currentSong = upcoming.song
    this.update({ phase: 'playing', snippetUrl: upcoming.snippetUrl, playback: 'running', take: 1 })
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
    if (!silentIds.includes(song.spotifyId)) silentIds.push(song.spotifyId)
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
    this.update({ phase: 'revealed', card: { artist, year, title } })
    this.prefetch()
  }

  reshuffle(): void {
    this.saveDrawOrder(this.shuffledDeckIds())
    this.prefetch()
    if (this.currentTurn.phase === 'exhausted') this.update({ phase: 'idle' })
  }

  snippetEnded(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'ended' })
  }

  private peekSong(): Song | undefined {
    const [nextId] = this.loadDrawOrder()
    return this.deck.find((song) => song.spotifyId === nextId)
  }

  private loadDrawOrder(): string[] {
    const storedIds = parseIds(this.dependencies.storage.get(DRAW_ORDER_KEY))
    if (!storedIds) {
      const shuffledIds = this.shuffledDeckIds()
      this.saveDrawOrder(shuffledIds)
      return shuffledIds
    }
    const silentIds = this.loadSilentIds()
    return storedIds.filter(
      (spotifyId) => !silentIds.includes(spotifyId) && this.deck.some((song) => song.spotifyId === spotifyId),
    )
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

function parseIds(stored: string | null): string[] | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    return Array.isArray(parsed) && parsed.every((id) => typeof id === 'string') ? parsed : undefined
  } catch {
    return undefined
  }
}
