import type { KeyValueStorage } from '../dependencies'

export type StoredDrawOrder = { deck: string[]; remaining: string[] }

export type StoredImport = { name: string | undefined; csv: string }

const DRAW_ORDER_KEY = 'temazo.songDrawOrder'
const IMPORTED_DECK_KEY = 'temazo.importedDeck'
const SILENT_SONGS_KEY = 'temazo.silentSongIds'
const LEGACY_SPOTIFY_ID_KEYS = ['temazo.drawOrder', 'temazo.silentSongs']
const DESELECTED_DECKS_KEY = 'temazo.deselectedDeckIds'
const DISALLOWED_DECADES_KEY = 'temazo.disallowedDecades'

export function removeLegacySpotifyIdKeys(storage: KeyValueStorage): void {
  for (const legacyKey of LEGACY_SPOTIFY_ID_KEYS) storage.remove(legacyKey)
}

export function readDrawOrder(storage: KeyValueStorage): StoredDrawOrder | undefined {
  return parseDrawOrder(storage.get(DRAW_ORDER_KEY))
}

export function writeDrawOrder(storage: KeyValueStorage, drawOrder: StoredDrawOrder): void {
  storage.set(DRAW_ORDER_KEY, JSON.stringify(drawOrder))
}

export function readImportedDeck(storage: KeyValueStorage): StoredImport | undefined {
  return parseStoredImport(storage.get(IMPORTED_DECK_KEY))
}

export function writeImportedDeck(storage: KeyValueStorage, importedDeck: { name: string; csv: string }): void {
  storage.set(IMPORTED_DECK_KEY, JSON.stringify(importedDeck))
}

export function removeImportedDeck(storage: KeyValueStorage): void {
  storage.remove(IMPORTED_DECK_KEY)
}

export function readSilentSongIds(storage: KeyValueStorage): string[] {
  return parseIds(storage.get(SILENT_SONGS_KEY)) ?? []
}

export function writeSilentSongIds(storage: KeyValueStorage, songIds: string[]): void {
  storage.set(SILENT_SONGS_KEY, JSON.stringify(songIds))
}

export function readDeselectedDeckIds(storage: KeyValueStorage): string[] {
  return parseIds(storage.get(DESELECTED_DECKS_KEY)) ?? []
}

export function writeDeselectedDeckIds(storage: KeyValueStorage, deckIds: string[]): void {
  storage.set(DESELECTED_DECKS_KEY, JSON.stringify(deckIds))
}

export function readDisallowedDecades(storage: KeyValueStorage): number[] {
  return parseDecades(storage.get(DISALLOWED_DECADES_KEY)) ?? []
}

export function writeDisallowedDecades(storage: KeyValueStorage, decades: number[]): void {
  storage.set(DISALLOWED_DECADES_KEY, JSON.stringify(decades))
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
    return { name: undefined, csv: stored }
  }
  return undefined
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
