import { parseDeck, type IncludedDeck, type ParsedDeck, type RejectedRow, type Song } from './deck'
import type { HttpTransport, KeyValueStorage, RandomSource } from './dependencies'
import { findSnippetUrl } from './snippets'

export type Card = Pick<Song, 'artist' | 'year' | 'title'>

export type DeckChoice = { id: string; name: string; selected: boolean }

export type DrawPileDeck = DeckChoice & { songCount: number }

export type DecadeChoice = { decade: number; allowed: boolean }

export type DrawPileState = {
  decks: DrawPileDeck[]
  decades: DecadeChoice[]
  songCount: number
  silentSongs: Card[]
  rejectedRows: RejectedRow[]
}

export type NextSong = { kind: 'song'; song: Song; snippetUrl: string } | { kind: 'exhausted' }

export type DrawPileDependencies = {
  includedDecks: IncludedDeck[]
  transport: HttpTransport
  storage: KeyValueStorage
  random: RandomSource
}

const DRAW_ORDER_KEY = 'temazo.songDrawOrder'
const IMPORTED_DECK_KEY = 'temazo.importedDeck'
const SILENT_SONGS_KEY = 'temazo.silentSongIds'
const LEGACY_SPOTIFY_ID_KEYS = ['temazo.drawOrder', 'temazo.silentSongs']
const DESELECTED_DECKS_KEY = 'temazo.deselectedDeckIds'
const DISALLOWED_DECADES_KEY = 'temazo.disallowedDecades'
const IMPORTED_DECK_FALLBACK_NAME = 'Mazo importado'

export const IMPORTED_DECK_ID = 'imported'

export function createDrawPile(dependencies: DrawPileDependencies): DrawPile {
  return new DrawPile(dependencies)
}

export class DrawPile {
  private readonly includedDecks: PlayableDeck[]
  private importedDeck: (PlayableDeck & Pick<ParsedDeck, 'rejectedRows'>) | undefined
  private readonly listeners = new Set<(state: DrawPileState) => void>()
  private prepared: Promise<NextSong | undefined> | undefined
  private currentState: DrawPileState | undefined

  constructor(private readonly dependencies: DrawPileDependencies) {
    for (const legacyKey of LEGACY_SPOTIFY_ID_KEYS) dependencies.storage.remove(legacyKey)
    this.includedDecks = dependencies.includedDecks.map(({ id, name, csv }) => ({ id, name, songs: parseDeck(csv).songs }))
    const storedImport = parseStoredImport(dependencies.storage.get(IMPORTED_DECK_KEY))
    this.importedDeck = storedImport && importedDeckOf(storedImport)
    this.prepareNext()
  }

  get state(): DrawPileState {
    this.currentState ??= {
      decks: this.decks(),
      decades: this.decades(),
      songCount: this.pool().length,
      silentSongs: this.silentSongs(),
      rejectedRows: this.importedDeck?.rejectedRows ?? [],
    }
    return this.currentState
  }

  subscribe(listener: (state: DrawPileState) => void): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => this.listeners.delete(listener)
  }

  setDeckSelected(deckId: string, selected: boolean): void {
    const deselectedIds = this.loadDeselectedDeckIds().filter((id) => id !== deckId)
    if (!selected) deselectedIds.push(deckId)
    this.dependencies.storage.set(DESELECTED_DECKS_KEY, JSON.stringify(deselectedIds))
    this.settingsChanged()
  }

  setDecadeAllowed(decade: number, allowed: boolean): void {
    const disallowedDecades = this.loadDisallowedDecades().filter((disallowed) => disallowed !== decade)
    if (!allowed) disallowedDecades.push(decade)
    this.dependencies.storage.set(DISALLOWED_DECADES_KEY, JSON.stringify(disallowedDecades))
    this.settingsChanged()
  }

  importDeck(deckCsv: string, fileName: string): boolean {
    const importedDeck = importedDeckOf({ name: deckNameOf(fileName), csv: deckCsv })
    if (importedDeck.songs.length === 0) return false
    this.dependencies.storage.set(IMPORTED_DECK_KEY, JSON.stringify({ name: importedDeck.name, csv: deckCsv }))
    this.importedDeck = importedDeck
    this.setDeckSelected(IMPORTED_DECK_ID, true)
    return true
  }

  removeImportedDeck(): void {
    this.dependencies.storage.remove(IMPORTED_DECK_KEY)
    this.importedDeck = undefined
    this.setDeckSelected(IMPORTED_DECK_ID, true)
  }

  reshuffle(): void {
    const poolIds = this.poolIds()
    this.saveDrawOrder({ deck: poolIds, remaining: this.shuffled(poolIds) })
    this.prepareNext()
  }

  hasNextSong(): boolean {
    return this.playableIds().length > 0
  }

  takeNext(): Promise<NextSong | undefined> {
    const next = this.prepared ?? this.prepareNext()
    this.prepared = undefined
    return next
  }

  markDrawn(songId: string): void {
    const { deck, remaining } = this.loadDrawOrder()
    this.saveDrawOrder({ deck, remaining: remaining.filter((remainingId) => remainingId !== songId) })
  }

  prepareNext(): Promise<NextSong | undefined> {
    const next = this.resolveNext().catch(() => undefined)
    this.prepared = next
    void next.then((resolved) => {
      if (!resolved && this.prepared === next) this.prepared = undefined
    })
    return next
  }

  private settingsChanged(): void {
    this.prepareNext()
    this.notify()
  }

  private notify(): void {
    this.currentState = undefined
    if (this.listeners.size === 0) return
    const state = this.state
    for (const listener of this.listeners) listener(state)
  }

  private async resolveNext(): Promise<NextSong> {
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
    if (silentIds.includes(song.id)) return
    silentIds.push(song.id)
    this.dependencies.storage.set(SILENT_SONGS_KEY, JSON.stringify(silentIds))
    this.notify()
  }

  private loadSilentIds(): string[] {
    return parseIds(this.dependencies.storage.get(SILENT_SONGS_KEY)) ?? []
  }

  private decks(): DrawPileDeck[] {
    const deselectedIds = this.loadDeselectedDeckIds()
    return this.allDecks().map(({ id, name, songs }) => ({
      id,
      name,
      selected: !deselectedIds.includes(id),
      songCount: songs.length,
    }))
  }

  private decades(): DecadeChoice[] {
    const decades = [...new Set(this.availableSongs().map(({ year }) => decadeOf(year)))].sort((a, b) => a - b)
    const disallowedDecades = this.loadDisallowedDecades()
    return decades.map((decade) => ({ decade, allowed: !disallowedDecades.includes(decade) }))
  }

  private silentSongs(): Card[] {
    const songsById = songsByIdOf(this.availableSongs())
    return this.loadSilentIds().flatMap((songId) => {
      const song = songsById.get(songId)
      return song ? [{ artist: song.artist, year: song.year, title: song.title }] : []
    })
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
