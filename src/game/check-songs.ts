import { parseDeck, type Song } from './deck'
import type { HttpTransport } from '../dependencies'
import { findStudioRecording, type Candidate } from './snippets'

export type SongCheckOutcome =
  | {
      kind: 'matched'
      provider: Candidate['source']['provider']
      artist: string
      title: string
      releaseDate: string | undefined
    }
  | { kind: 'none' }
  | { kind: 'failed'; reason: string }

export type SongCheck = {
  song: Pick<Song, 'title' | 'year' | 'artist'>
  outcome: SongCheckOutcome
}

export async function checkSongs(deckCsv: string, transport: HttpTransport): Promise<SongCheck[]> {
  const checks: SongCheck[] = []
  for (const song of parseDeck(deckCsv).songs) {
    checks.push({
      song: { title: song.title, year: song.year, artist: song.artist },
      outcome: await checkSong(song, transport),
    })
  }
  return checks
}

async function checkSong(song: Song, transport: HttpTransport): Promise<SongCheckOutcome> {
  try {
    const recording = await findStudioRecording(song, transport)
    if (!recording) return { kind: 'none' }
    return {
      kind: 'matched',
      provider: recording.source.provider,
      artist: recording.artist,
      title: recording.title,
      releaseDate: recording.releaseDate.slice(0, 10) || undefined,
    }
  } catch (error) {
    return { kind: 'failed', reason: error instanceof Error ? error.message : String(error) }
  }
}

export function formatSongCheck({ song, outcome }: SongCheck): string {
  return `${song.artist} - ${song.title} (${song.year}) -> ${describeOutcome(outcome)}`
}

function describeOutcome(outcome: SongCheckOutcome): string {
  if (outcome.kind === 'none') return 'none'
  if (outcome.kind === 'failed') return `lookup failed: ${outcome.reason}`
  const released = outcome.releaseDate ? `released ${outcome.releaseDate}` : 'release date unknown'
  return `${outcome.provider}: ${outcome.artist} - ${outcome.title}, ${released}`
}
