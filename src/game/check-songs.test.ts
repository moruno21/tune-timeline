import { describe, expect, it } from 'vitest'
import { checkSongs, formatSongCheck } from './check-songs'
import { FakeTransport } from './fakes'
import deezerFriendsInLowPlaces from './fixtures/deezer-search-garth-brooks-friends-in-low-places.json'
import itunesFriendsInLowPlaces from './fixtures/itunes-search-garth-brooks-friends-in-low-places.json'
import deezerSober from './fixtures/deezer-search-tool-sober.json'
import itunesBohemianRhapsody from './fixtures/itunes-search-queen-bohemian-rhapsody.json'
import itunesSober from './fixtures/itunes-search-tool-sober.json'

const itunesSearch = (term: string) =>
  `https://itunes.apple.com/search?${new URLSearchParams({ term, country: 'ES', entity: 'song', limit: '10' })}`

const deezerSearch = (q: string) => `https://api.deezer.com/search?${new URLSearchParams({ q, limit: '10', output: 'jsonp' })}`

const deckOf = (title: string, year: number, artist: string) =>
  `type,url,top,center,bottom\nsong,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,${title},${year},${artist}\n`

describe('checkSongs', () => {
  it('reports the iTunes recording a Song matched', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Queen Bohemian Rhapsody'), itunesBohemianRhapsody)

    const checks = await checkSongs(
      'type,url,top,center,bottom\nsong,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen\n',
      transport,
    )

    expect(checks).toEqual([
      {
        song: { title: 'Bohemian Rhapsody', year: 1975, artist: 'Queen' },
        outcome: {
          kind: 'matched',
          provider: 'itunes',
          artist: 'Queen',
          title: 'Bohemian Rhapsody',
          releaseDate: '1975-10-31',
        },
      },
    ])
  })

  it('reports the Deezer recording a Song matched, without a release date', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Tool Sober'), itunesSober)
    transport.respond(deezerSearch('Tool Sober'), deezerSober)

    const checks = await checkSongs(deckOf('Sober', 1993, 'Tool'), transport)

    expect(checks.map((check) => check.outcome)).toEqual([
      { kind: 'matched', provider: 'deezer', artist: 'TOOL', title: 'Sober', releaseDate: undefined },
    ])
  })

  it('reports none when neither provider has a studio recording', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Garth Brooks Friends in Low Places'), itunesFriendsInLowPlaces)
    transport.respond(deezerSearch('Garth Brooks Friends in Low Places'), deezerFriendsInLowPlaces)

    const checks = await checkSongs(deckOf('Friends in Low Places', 1990, 'Garth Brooks'), transport)

    expect(checks.map((check) => check.outcome)).toEqual([{ kind: 'none' }])
  })

  it('reports a failed lookup and keeps checking the remaining Songs', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Queen Bohemian Rhapsody'), itunesBohemianRhapsody)

    const checks = await checkSongs(
      'type,url,top,center,bottom\n' +
        'song,https://open.spotify.com/track/0aaaaaaaaaaaaaaaaaaaaa,Layla,1970,Eric Clapton\n' +
        'song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen\n',
      transport,
    )

    expect(checks.map((check) => check.outcome.kind)).toEqual(['failed', 'matched'])
    expect(checks[0].outcome).toEqual({
      kind: 'failed',
      reason: 'No provider could be reached for 0aaaaaaaaaaaaaaaaaaaaa',
    })
  })

  it('prints one line per Song with its match or none', () => {
    const song = { title: 'Sober', year: 1993, artist: 'Tool' }

    const lines = [
      formatSongCheck({
        song,
        outcome: { kind: 'matched', provider: 'itunes', artist: 'TOOL', title: 'Sober', releaseDate: '1993-04-06' },
      }),
      formatSongCheck({
        song,
        outcome: { kind: 'matched', provider: 'deezer', artist: 'TOOL', title: 'Sober', releaseDate: undefined },
      }),
      formatSongCheck({ song, outcome: { kind: 'none' } }),
      formatSongCheck({ song, outcome: { kind: 'failed', reason: 'HTTP 403' } }),
    ]

    expect(lines).toEqual([
      'Tool - Sober (1993) -> itunes: TOOL - Sober, released 1993-04-06',
      'Tool - Sober (1993) -> deezer: TOOL - Sober, release date unknown',
      'Tool - Sober (1993) -> none',
      'Tool - Sober (1993) -> lookup failed: HTTP 403',
    ])
  })
})
