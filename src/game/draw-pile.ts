import { parseDeck, type IncludedDeck, type ParsedDeck, type RejectedRow, type Song } from './deck'
import type { KeyValueStorage, RandomSource } from '../dependencies'
import {
  readDeselectedDeckIds,
  readDisallowedDecades,
  readDrawOrder,
  readImportedDeck,
  readSilentSongIds,
  removeImportedDeck,
  removeLegacySpotifyIdKeys,
  writeDeselectedDeckIds,
  writeDisallowedDecades,
  writeDrawOrder,
  writeImportedDeck,
  writeSilentSongIds,
  type StoredDrawOrder,
} from './draw-pile-storage'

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

export type DrawSelection = { selectedDeckIds: readonly string[]; allowedDecades: readonly number[] }

export type NextSong = { kind: 'song'; song: Song; snippetUrl: string } | { kind: 'exhausted' }

export type SnippetLookup = { kind: 'found'; snippetUrl: string } | { kind: 'missing' } | { kind: 'unreachable' }

export type SnippetFinder = {
  find(song: Song): Promise<SnippetLookup>
}

export type DrawPileDependencies = {
  includedDecks: IncludedDeck[]
  snippetFinder: SnippetFinder
  storage: KeyValueStorage
  random: RandomSource
}

const IMPORTED_DECK_FALLBACK_NAME = 'Mazo importado'

export const IMPORTED_DECK_ID = 'imported'

export function createDrawPile(dependencies: DrawPileDependencies): DrawPile {
  return new DrawPile(dependencies)
}

export class DrawPile {
  private readonly includedDecks: PlayableDeck[]
  private importedDeck: (PlayableDeck & Pick<ParsedDeck, 'rejectedRows'>) | undefined
  private readonly listeners = new Set<(state: DrawPileState) => void>()
  private prepared: { selectionKey: string; next: Promise<NextSong | undefined> } | undefined
  private currentState: DrawPileState | undefined

  constructor(private readonly dependencies: DrawPileDependencies) {
    removeLegacySpotifyIdKeys(dependencies.storage)
    this.includedDecks = dependencies.includedDecks.map(({ id, name, csv }) => ({ id, name, songs: parseDeck(csv).songs }))
    const storedImport = readImportedDeck(dependencies.storage)
    this.importedDeck =
      storedImport && importedDeckOf({ name: storedImport.name ?? IMPORTED_DECK_FALLBACK_NAME, csv: storedImport.csv })
    this.prepareNext()
  }

  get state(): DrawPileState {
    this.currentState ??= {
      decks: this.decks(),
      decades: this.decades(),
      songCount: this.pool(this.liveSelection()).length,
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
    writeDeselectedDeckIds(this.dependencies.storage, deselectedIds)
    this.settingsChanged()
  }

  setDecadeAllowed(decade: number, allowed: boolean): void {
    const disallowedDecades = this.loadDisallowedDecades().filter((disallowed) => disallowed !== decade)
    if (!allowed) disallowedDecades.push(decade)
    writeDisallowedDecades(this.dependencies.storage, disallowedDecades)
    this.settingsChanged()
  }

  importDeck(deckCsv: string, fileName: string): boolean {
    const importedDeck = importedDeckOf({ name: deckNameOf(fileName), csv: deckCsv })
    if (importedDeck.songs.length === 0) return false
    writeImportedDeck(this.dependencies.storage, { name: importedDeck.name, csv: deckCsv })
    this.importedDeck = importedDeck
    this.setDeckSelected(IMPORTED_DECK_ID, true)
    return true
  }

  removeImportedDeck(): void {
    removeImportedDeck(this.dependencies.storage)
    this.importedDeck = undefined
    this.setDeckSelected(IMPORTED_DECK_ID, true)
  }

  reshuffle(selection = this.liveSelection()): void {
    const poolIds = this.poolIds(selection)
    this.saveDrawOrder({ deck: poolIds, remaining: this.shuffled(poolIds) })
    this.prepareNext(selection)
  }

  songCount(selection = this.liveSelection()): number {
    return this.pool(selection).length
  }

  hasNextSong(selection = this.liveSelection()): boolean {
    return this.playableIds(selection).length > 0
  }

  takeNext(selection = this.liveSelection()): Promise<NextSong | undefined> {
    const prepared = this.prepared?.selectionKey === selectionKeyOf(selection) ? this.prepared.next : undefined
    const next = prepared ?? this.prepareNext(selection)
    this.prepared = undefined
    return next
  }

  markDrawn(songId: string, selection = this.liveSelection()): void {
    const { deck, remaining } = this.loadDrawOrder(selection)
    this.saveDrawOrder({ deck, remaining: remaining.filter((remainingId) => remainingId !== songId) })
  }

  prepareNext(selection = this.liveSelection()): Promise<NextSong | undefined> {
    const next = this.resolveNext(selection).catch(() => undefined)
    this.prepared = { selectionKey: selectionKeyOf(selection), next }
    void next.then((resolved) => {
      if (!resolved && this.prepared?.next === next) this.prepared = undefined
    })
    return next
  }

  private settingsChanged(): void {
    this.currentState = undefined
    this.prepareNext()
    this.notify()
  }

  private notify(): void {
    this.currentState = undefined
    if (this.listeners.size === 0) return
    const state = this.state
    for (const listener of this.listeners) listener(state)
  }

  private async resolveNext(selection: DrawSelection): Promise<NextSong | undefined> {
    for (;;) {
      const song = this.peekSong(selection)
      if (!song) return { kind: 'exhausted' }
      const lookup = await this.dependencies.snippetFinder.find(song)
      if (lookup.kind === 'found') return { kind: 'song', song, snippetUrl: lookup.snippetUrl }
      if (lookup.kind === 'unreachable') return undefined
      this.markSilent(song)
    }
  }

  private markSilent(song: Song): void {
    const silentIds = this.loadSilentIds()
    if (silentIds.includes(song.id)) return
    silentIds.push(song.id)
    writeSilentSongIds(this.dependencies.storage, silentIds)
    this.notify()
  }

  private loadSilentIds(): string[] {
    return readSilentSongIds(this.dependencies.storage)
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

  private liveSelection(): DrawSelection {
    const { decks, decades } = this.currentState ?? { decks: this.decks(), decades: this.decades() }
    return {
      selectedDeckIds: decks.filter(({ selected }) => selected).map(({ id }) => id),
      allowedDecades: decades.filter(({ allowed }) => allowed).map(({ decade }) => decade),
    }
  }

  private pool(selection: DrawSelection): Song[] {
    const { selectedDeckIds, allowedDecades } = selection
    const selectedSongs = uniqueSongs(
      this.allDecks()
        .filter(({ id }) => selectedDeckIds.includes(id))
        .flatMap(({ songs }) => songs),
    )
    return selectedSongs.filter(({ year }) => allowedDecades.includes(decadeOf(year)))
  }

  private loadDisallowedDecades(): number[] {
    return readDisallowedDecades(this.dependencies.storage)
  }

  private poolIds(selection: DrawSelection): string[] {
    return this.pool(selection).map((song) => song.id)
  }

  private loadDeselectedDeckIds(): string[] {
    return readDeselectedDeckIds(this.dependencies.storage)
  }

  private peekSong(selection: DrawSelection): Song | undefined {
    const [nextId] = this.playableIds(selection)
    return nextId === undefined ? undefined : songsByIdOf(this.pool(selection)).get(nextId)
  }

  private playableIds(selection: DrawSelection): string[] {
    const poolIds = new Set(this.poolIds(selection))
    const silentIds = new Set(this.loadSilentIds())
    return this.loadDrawOrder(selection).remaining.filter((songId) => poolIds.has(songId) && !silentIds.has(songId))
  }

  private loadDrawOrder(selection: DrawSelection): StoredDrawOrder {
    const poolIds = this.poolIds(selection)
    const stored = readDrawOrder(this.dependencies.storage)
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
    writeDrawOrder(this.dependencies.storage, drawOrder)
  }

  private shuffled(songIds: string[]): string[] {
    const pool = [...songIds]
    const shuffled: string[] = []
    while (pool.length > 0) shuffled.push(...pool.splice(Math.floor(this.dependencies.random() * pool.length), 1))
    return shuffled
  }
}

function selectionKeyOf({ selectedDeckIds, allowedDecades }: DrawSelection): string {
  return JSON.stringify([[...selectedDeckIds].sort(), [...allowedDecades].sort((a, b) => a - b)])
}

function decadeOf(year: number): number {
  return Math.floor(year / 10) * 10
}

type PlayableDeck = { id: string; name: string; songs: Song[] }

function importedDeckOf({ name, csv }: { name: string; csv: string }): PlayableDeck & Pick<ParsedDeck, 'rejectedRows'> {
  return { id: IMPORTED_DECK_ID, name, ...parseDeck(csv) }
}

function deckNameOf(fileName: string): string {
  return fileName.replace(/\.csv$/i, '').trim() || IMPORTED_DECK_FALLBACK_NAME
}

function uniqueSongs(songs: Song[]): Song[] {
  return [...songsByIdOf(songs).values()]
}

function songsByIdOf(songs: Song[]): Map<string, Song> {
  const songsById = new Map<string, Song>()
  for (const song of songs) if (!songsById.has(song.id)) songsById.set(song.id, song)
  return songsById
}
