import type { Song } from './deck'
import type { HttpTransport, KeyValueStorage } from '../dependencies'
import type { SnippetFinder, SnippetLookup } from './draw-pile'

type Provider = 'itunes' | 'deezer'

type SnippetSource = { provider: Provider; id: number }

type ItunesTrack = {
  trackId: number
  artistName: string
  trackName: string
  collectionName?: string
  releaseDate?: string
  previewUrl?: string
}

type ItunesResponse = { results: ItunesTrack[] }

type DeezerTrack = {
  id: number
  title: string
  artist: { name: string }
  album: { title: string }
  preview?: string
}

type DeezerSearchResponse = { data: DeezerTrack[] }

export type Candidate = {
  source: SnippetSource
  artist: string
  title: string
  album: string
  releaseDate: string
  previewUrl: string | undefined
}

const ALTERED_TITLE_WORDS = [
  'live',
  'remix',
  'mix',
  'karaoke',
  'unplugged',
  'acoustic',
  'cover',
  'instrumental',
  'demo',
  'rehearsal',
  'a cappella',
  'tribute',
  'in the style of',
  'made famous',
  'sped up',
  'slowed',
  're recorded',
  'en vivo',
  'en directo',
  'directo',
]

const ALTERED_ALBUM_WORDS = ['live', 'karaoke', 'unplugged', 'tribute', 'lullaby', 'en vivo', 'en directo']

const DEEZER_NO_DATA = 800

const COLLABORATOR_SEPARATOR = /\s*(?:\bfeat\b\.?|\bft\b\.?|\bfeaturing\b|&|,)\s*/

export function createItunesDeezerSnippetFinder(transport: HttpTransport, storage: KeyValueStorage): SnippetFinder {
  return { find: (song) => findSnippet(song, transport, storage) }
}

async function findSnippet(song: Song, transport: HttpTransport, storage: KeyValueStorage): Promise<SnippetLookup> {
  let unreachableProvider = false
  const cachedSource = readSnippetSource(song, storage)
  if (cachedSource) {
    const freshUrl = await fetchPreviewUrl(cachedSource, transport).catch(() => {
      unreachableProvider = true
      return undefined
    })
    if (freshUrl) return { kind: 'found', snippetUrl: freshUrl }
  }
  const match = await findStudioRecording(song, transport).catch(() => {
    unreachableProvider = true
    return undefined
  })
  if (match?.previewUrl) {
    storage.set(snippetSourceKey(song), JSON.stringify(match.source))
    return { kind: 'found', snippetUrl: match.previewUrl }
  }
  return unreachableProvider ? { kind: 'unreachable' } : { kind: 'missing' }
}

export async function findStudioRecording(song: Song, transport: HttpTransport): Promise<Candidate | undefined> {
  let unreachableProvider = false
  for (const search of [searchItunes, searchDeezer]) {
    const candidates = await search(song, transport).catch(() => undefined)
    if (!candidates) {
      unreachableProvider = true
      continue
    }
    const match = earliestStudioRecording(song, candidates)
    if (match) return match
  }
  if (unreachableProvider) throw new Error(`No provider could be reached for ${song.artist} - ${song.title}`)
  return undefined
}

function snippetSourceKey(song: Song): string {
  return `snippetSource:${song.id}`
}

function readSnippetSource(song: Song, storage: KeyValueStorage): SnippetSource | undefined {
  const stored = storage.get(snippetSourceKey(song))
  if (!stored) return undefined
  try {
    return parseSnippetSource(JSON.parse(stored))
  } catch {
    return undefined
  }
}

function parseSnippetSource(value: unknown): SnippetSource | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { provider, id } = value as Record<string, unknown>
  if (provider !== 'itunes' && provider !== 'deezer') return undefined
  if (typeof id !== 'number' || !Number.isInteger(id)) return undefined
  return { provider, id }
}

async function fetchPreviewUrl(source: SnippetSource, transport: HttpTransport): Promise<string | undefined> {
  if (source.provider === 'itunes') {
    const query = new URLSearchParams({ id: String(source.id), country: 'ES' })
    const response = (await transport.getJson(`https://itunes.apple.com/lookup?${query}`)) as ItunesResponse
    return response.results[0]?.previewUrl
  }
  const query = new URLSearchParams({ output: 'jsonp' })
  const response = await transport.getJsonp(`https://api.deezer.com/track/${source.id}?${query}`)
  if (isDeezerNoData(response)) return undefined
  return deezerResponse<DeezerTrack>(response).preview || undefined
}

function isDeezerNoData(response: unknown): boolean {
  return (response as { error?: { code?: number } } | null)?.error?.code === DEEZER_NO_DATA
}

async function searchItunes(song: Song, transport: HttpTransport): Promise<Candidate[]> {
  const query = new URLSearchParams({ term: searchTerm(song), country: 'ES', entity: 'song', limit: '10' })
  const response = (await transport.getJson(`https://itunes.apple.com/search?${query}`)) as ItunesResponse
  return response.results.map((track) => ({
    source: { provider: 'itunes', id: track.trackId },
    artist: track.artistName,
    title: track.trackName,
    album: track.collectionName ?? '',
    releaseDate: track.releaseDate ?? '',
    previewUrl: track.previewUrl,
  }))
}

async function searchDeezer(song: Song, transport: HttpTransport): Promise<Candidate[]> {
  const query = new URLSearchParams({ q: searchTerm(song), limit: '10', output: 'jsonp' })
  const response = deezerResponse<DeezerSearchResponse>(await transport.getJsonp(`https://api.deezer.com/search?${query}`))
  return response.data.map((track) => ({
    source: { provider: 'deezer', id: track.id },
    artist: track.artist.name,
    title: track.title,
    album: track.album.title,
    releaseDate: '',
    previewUrl: track.preview || undefined,
  }))
}

function deezerResponse<T>(response: unknown): T {
  if (typeof response === 'object' && response !== null && 'error' in response) {
    throw new Error(`Deezer error: ${JSON.stringify(response.error)}`)
  }
  return response as T
}

function searchTerm(song: Song): string {
  return `${song.artist} ${song.title}`
}

function earliestStudioRecording(song: Song, candidates: Candidate[]): Candidate | undefined {
  return candidates
    .filter((candidate) => candidate.previewUrl && isStudioRecordingOf(song, candidate))
    .reduce<Candidate | undefined>(
      (earliest, candidate) => (!earliest || candidate.releaseDate < earliest.releaseDate ? candidate : earliest),
      undefined,
    )
}

function isStudioRecordingOf(song: Song, candidate: Candidate): boolean {
  return (
    artistsMatch(song.artist, candidate.artist) &&
    baseTitle(candidate.title) === baseTitle(song.title) &&
    !mentionsAny(candidate.title, ALTERED_TITLE_WORDS, song.title) &&
    !mentionsAny(candidate.album, ALTERED_ALBUM_WORDS, song.title)
  )
}

function artistsMatch(songArtist: string, candidateArtist: string): boolean {
  const songArtists = collaborators(songArtist)
  const candidateArtists = collaborators(candidateArtist)
  return candidateArtists.includes(songArtists[0]) || songArtists.includes(candidateArtists[0])
}

function collaborators(artist: string): string[] {
  return artist
    .split(COLLABORATOR_SEPARATOR)
    .map(normalize)
    .filter((name) => name.length > 0)
}

function baseTitle(title: string): string {
  return normalize(title.replace(/\s*[([].*$/, '').replace(/\s+-\s+.*$/, ''))
}

function mentionsAny(text: string, words: string[], songTitle: string): boolean {
  const normalizedText = ` ${normalize(text)} `
  const normalizedSongTitle = ` ${normalize(songTitle)} `
  return words.some((word) => normalizedText.includes(` ${word} `) && !normalizedSongTitle.includes(` ${word} `))
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
    .trim()
}
