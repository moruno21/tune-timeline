import { CATEGORIES_BY_DIFFICULTY, type Category, type Difficulty } from './categories'
import { parseDeck, type IncludedDeck, type ParsedDeck, type RejectedRow, type Song } from './deck'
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

export type DeckChoice = { id: string; name: string; selected: boolean }

export type DecadeChoice = { decade: number; allowed: boolean }

type Upcoming = { kind: 'song'; song: Song; snippetUrl: string } | { kind: 'exhausted' }

export type GameDependencies = {
  includedDecks: IncludedDeck[]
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
const LINKED_KEY = 'temazo.linked'
const DESELECTED_DECKS_KEY = 'temazo.deselectedDeckIds'
const DISALLOWED_DECADES_KEY = 'temazo.disallowedDecades'
const IMPORTED_DECK_FALLBACK_NAME = 'Mazo importado'

export const IMPORTED_DECK_ID = 'imported'

export function createGame(dependencies: GameDependencies): Game {
  return new Game(dependencies)
}

export class Game {
  private currentTurn: Turn = { phase: 'idle' }
  private currentSong: Song | undefined
  private readonly includedDecks: PlayableDeck[]
  private importedDeck: (PlayableDeck & Pick<ParsedDeck, 'rejectedRows'>) | undefined
  private readonly listeners = new Set<(turn: Turn) => void>()
  private upcoming: Promise<Upcoming | undefined> | undefined
  private turnsStarted = 0

  constructor(private readonly dependencies: GameDependencies) {
    for (const legacyKey of LEGACY_SPOTIFY_ID_KEYS) dependencies.storage.remove(legacyKey)
    this.includedDecks = dependencies.includedDecks.map(({ id, name, csv }) => ({ id, name, songs: parseDeck(csv).songs }))
    const storedImport = parseStoredImport(dependencies.storage.get(IMPORTED_DECK_KEY))
    this.importedDeck = storedImport && importedDeckOf(storedImport)
    this.prefetch()
  }

  get rejectedRows(): RejectedRow[] {
    return this.importedDeck?.rejectedRows ?? []
  }

  get decks(): DeckChoice[] {
    const deselectedIds = this.loadDeselectedDeckIds()
    return this.allDecks().map(({ id, name }) => ({ id, name, selected: !deselectedIds.includes(id) }))
  }

  deckSongCount(deckId: string): number {
    return this.allDecks().find(({ id }) => id === deckId)?.songs.length ?? 0
  }

  setDeckSelected(deckId: string, selected: boolean): void {
    const deselectedIds = this.loadDeselectedDeckIds().filter((id) => id !== deckId)
    if (!selected) deselectedIds.push(deckId)
    this.dependencies.storage.set(DESELECTED_DECKS_KEY, JSON.stringify(deselectedIds))
    this.prefetch()
  }

  get decades(): DecadeChoice[] {
    const decades = [...new Set(this.availableSongs().map(({ year }) => decadeOf(year)))].sort((a, b) => a - b)
    const disallowedDecades = this.loadDisallowedDecades()
    return decades.map((decade) => ({ decade, allowed: !disallowedDecades.includes(decade) }))
  }

  setDecadeAllowed(decade: number, allowed: boolean): void {
    const disallowedDecades = this.loadDisallowedDecades().filter((disallowed) => disallowed !== decade)
    if (!allowed) disallowedDecades.push(decade)
    this.dependencies.storage.set(DISALLOWED_DECADES_KEY, JSON.stringify(disallowedDecades))
    this.prefetch()
  }

  get allowedSongCount(): number {
    return this.pool().length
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

  get linked(): boolean {
    return this.dependencies.storage.get(LINKED_KEY) === 'true'
  }

  setLinked(linked: boolean): void {
    if (this.currentTurn.phase !== 'idle') return
    this.dependencies.storage.set(LINKED_KEY, String(linked))
  }

  get silentSongs(): Card[] {
    const songsById = songsByIdOf(this.availableSongs())
    return this.loadSilentIds().flatMap((songId) => {
      const song = songsById.get(songId)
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
    await this.startTurn()
  }

  private async startTurn(): Promise<void> {
    if (this.allowedSongCount === 0) return
    if (this.playableIds().length === 0) {
      this.update({ phase: 'exhausted' })
      return
    }
    const turnNumber = ++this.turnsStarted
    const category = this.pickCategory()
    this.update({ phase: 'spinning', category })
    const pendingUpcoming = this.upcoming ?? this.prefetch()
    this.upcoming = undefined
    await this.dependencies.clock.wait(SPIN_MILLISECONDS)
    if (turnNumber !== this.turnsStarted) return
    this.update({ phase: 'countdown', category })
    const [upcoming] = await Promise.all([pendingUpcoming, this.dependencies.clock.wait(COUNTDOWN_MILLISECONDS)])
    if (turnNumber !== this.turnsStarted) return
    if (!upcoming) {
      this.update({ phase: 'offline' })
      return
    }
    if (upcoming.kind === 'exhausted') {
      this.update({ phase: 'exhausted' })
      return
    }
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
    const { id, artist, year, title } = this.currentSong
    this.markDrawn(id)
    this.update({ phase: 'revealed', category: this.currentTurn.category, card: { artist, year, title } })
    this.prefetch()
  }

  leave(): void {
    if (this.currentTurn.phase === 'idle') return
    this.turnsStarted++
    this.update({ phase: 'idle' })
  }

  async reshuffle(): Promise<void> {
    const poolIds = this.poolIds()
    this.saveDrawOrder({ deck: poolIds, remaining: this.shuffled(poolIds) })
    this.prefetch()
    if (this.currentTurn.phase === 'exhausted') await this.startTurn()
  }

  importDeck(deckCsv: string, fileName: string): boolean {
    const importedDeck = importedDeckOf({ name: deckNameOf(fileName), csv: deckCsv })
    if (importedDeck.songs.length === 0) return false
    this.dependencies.storage.set(IMPORTED_DECK_KEY, JSON.stringify({ name: importedDeck.name, csv: deckCsv }))
    this.importedDeck = importedDeck
    this.setDeckSelected(IMPORTED_DECK_ID, true)
    if (this.currentTurn.phase === 'exhausted') this.update({ phase: 'idle' })
    return true
  }

  removeImportedDeck(): void {
    this.dependencies.storage.remove(IMPORTED_DECK_KEY)
    this.importedDeck = undefined
    this.setDeckSelected(IMPORTED_DECK_ID, true)
  }

  snippetEnded(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'ended' })
  }

  private allDecks(): PlayableDeck[] {
    return this.importedDeck ? [...this.includedDecks, this.importedDeck] : this.includedDecks
  }

  private availableSongs(): Song[] {
    return uniqueSongs(this.allDecks().flatMap(({ songs }) => songs))
  }

  private pool(): Song[] {
    const disallowedDecades = this.loadDisallowedDecades()
    return this.selectedSongs().filter(({ year }) => !disallowedDecades.includes(decadeOf(year)))
  }

  private selectedSongs(): Song[] {
    const deselectedIds = this.loadDeselectedDeckIds()
    return uniqueSongs(this.allDecks().filter(({ id }) => !deselectedIds.includes(id)).flatMap(({ songs }) => songs))
  }

  private loadDisallowedDecades(): number[] {
    return parseDecades(this.dependencies.storage.get(DISALLOWED_DECADES_KEY)) ?? []
  }

  private poolIds(): string[] {
    return this.pool().map((song) => song.id)
  }

  private loadDeselectedDeckIds(): string[] {
    return parseIds(this.dependencies.storage.get(DESELECTED_DECKS_KEY)) ?? []
  }

  private peekSong(): Song | undefined {
    const [nextId] = this.playableIds()
    return nextId === undefined ? undefined : songsByIdOf(this.pool()).get(nextId)
  }

  private playableIds(): string[] {
    const poolIds = new Set(this.poolIds())
    const silentIds = new Set(this.loadSilentIds())
    return this.loadDrawOrder().remaining.filter((songId) => poolIds.has(songId) && !silentIds.has(songId))
  }

  private markDrawn(songId: string): void {
    const { deck, remaining } = this.loadDrawOrder()
    this.saveDrawOrder({ deck, remaining: remaining.filter((remainingId) => remainingId !== songId) })
  }

  private loadDrawOrder(): StoredDrawOrder {
    const poolIds = this.poolIds()
    const stored = parseDrawOrder(this.dependencies.storage.get(DRAW_ORDER_KEY))
    if (!stored) {
      const fresh = { deck: poolIds, remaining: this.shuffled(poolIds) }
      this.saveDrawOrder(fresh)
      return fresh
    }
    const knownIds = new Set(stored.deck)
    const newIds = poolIds.filter((songId) => !knownIds.has(songId))
    if (newIds.length === 0) return stored
    const remaining = [...stored.remaining]
    for (const newId of newIds)
      remaining.splice(Math.floor(this.dependencies.random() * (remaining.length + 1)), 0, newId)
    const updated = { deck: [...stored.deck, ...newIds], remaining }
    this.saveDrawOrder(updated)
    return updated
  }

  private saveDrawOrder(drawOrder: StoredDrawOrder): void {
    this.dependencies.storage.set(DRAW_ORDER_KEY, JSON.stringify(drawOrder))
  }

  private shuffled(songIds: string[]): string[] {
    const pool = [...songIds]
    const shuffled: string[] = []
    while (pool.length > 0) shuffled.push(...pool.splice(Math.floor(this.dependencies.random() * pool.length), 1))
    return shuffled
  }

  private update(turn: Turn): void {
    this.currentTurn = turn
    for (const listener of this.listeners) listener(turn)
  }
}

function decadeOf(year: number): number {
  return Math.floor(year / 10) * 10
}

type StoredDrawOrder = { deck: string[]; remaining: string[] }

type PlayableDeck = { id: string; name: string; songs: Song[] }

type StoredImport = { name: string; csv: string }

function importedDeckOf({ name, csv }: StoredImport): PlayableDeck & Pick<ParsedDeck, 'rejectedRows'> {
  return { id: IMPORTED_DECK_ID, name, ...parseDeck(csv) }
}

function deckNameOf(fileName: string): string {
  return fileName.replace(/\.csv$/i, '').trim() || IMPORTED_DECK_FALLBACK_NAME
}

function parseStoredImport(stored: string | null): StoredImport | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    if (typeof parsed === 'object' && parsed !== null) {
      const { name, csv } = parsed as Record<string, unknown>
      if (typeof name === 'string' && typeof csv === 'string') return { name, csv }
    }
  } catch {
    return { name: IMPORTED_DECK_FALLBACK_NAME, csv: stored }
  }
  return undefined
}

function uniqueSongs(songs: Song[]): Song[] {
  return [...songsByIdOf(songs).values()]
}

function songsByIdOf(songs: Song[]): Map<string, Song> {
  const songsById = new Map<string, Song>()
  for (const song of songs) if (!songsById.has(song.id)) songsById.set(song.id, song)
  return songsById
}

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

function parseDecades(stored: string | null): number[] | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    return Array.isArray(parsed) && parsed.every(Number.isInteger) ? parsed : undefined
  } catch {
    return undefined
  }
}

function isSongIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string')
}
