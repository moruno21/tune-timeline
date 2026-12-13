import { describe, expect, it } from 'vitest'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck, pressNextSong } from './fakes'
import itunesBohemianRhapsody from './fixtures/itunes-search-queen-bohemian-rhapsody.json'
import itunesBohemianRhapsodyLookup from './fixtures/itunes-lookup-queen-bohemian-rhapsody.json'
import deezerSoberTrack from './fixtures/deezer-track-tool-sober.json'
import deezerFriendsInLowPlaces from './fixtures/deezer-search-garth-brooks-friends-in-low-places.json'
import deezerSober from './fixtures/deezer-search-tool-sober.json'
import itunesFriendsInLowPlaces from './fixtures/itunes-search-garth-brooks-friends-in-low-places.json'
import itunesLayla from './fixtures/itunes-search-eric-clapton-layla.json'
import itunesDespacito from './fixtures/itunes-search-luis-fonsi-despacito.json'
import itunesMalamente from './fixtures/itunes-search-rosalia-malamente.json'
import itunesSober from './fixtures/itunes-search-tool-sober.json'
import { createGame } from './game'

type ItunesFixture = { results: { trackId: number; previewUrl?: string }[] }

const itunesSearch = (term: string) =>
  `https://itunes.apple.com/search?${new URLSearchParams({ term, country: 'ES', entity: 'song', limit: '10' })}`

const deezerSearch = (q: string) => `https://api.deezer.com/search?${new URLSearchParams({ q, limit: '10', output: 'jsonp' })}`

const isSearch = (url: string) => url.includes('/search?')

const isDeezer = (url: string) => url.startsWith('https://api.deezer.com/')

const itunesPreview = (fixture: ItunesFixture, trackId: number) =>
  fixture.results.find((result) => result.trackId === trackId)?.previewUrl

const deckOf = (title: string, year: number, artist: string, spotifyId = '4u7EnebtmKWzUH433cf5Qv') =>
  `type,url,top,center,bottom\nsong,https://open.spotify.com/track/${spotifyId},${title},${year},${artist}\n`

async function playOneTurn(deckCsv: string, transport: FakeTransport, storage = new InMemoryStorage()) {
  const clock = new FakeClock()
  const game = createGame({ includedDecks: singleIncludedDeck(deckCsv), transport, storage, random: fixedRandom(0), clock })
  game.reshuffle()
  const turnStarted = pressNextSong(game)
  await clock.run(6000)
  await turnStarted
  return game.turn
}

describe('Snippet lookup', () => {
  it('picks the earliest studio recording, skipping live versions and live albums', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Eric Clapton Layla'), itunesLayla)

    const turn = await playOneTurn(deckOf('Layla', 1970, 'Eric Clapton'), transport)

    expect(turn).toMatchObject({ phase: 'playing', snippetUrl: itunesPreview(itunesLayla, 1440912844) })
  })

  it('ignores featured collaborators and rejects remixes when matching the artist', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Luis Fonsi Despacito'), itunesDespacito)

    const turn = await playOneTurn(deckOf('Despacito', 2017, 'Luis Fonsi'), transport)

    expect(turn).toMatchObject({ phase: 'playing', snippetUrl: itunesPreview(itunesDespacito, 1447401620) })
  })

  it('matches the artist regardless of case and accents', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Rosalia Malamente'), itunesMalamente)

    const turn = await playOneTurn(deckOf('Malamente', 2018, 'Rosalia'), transport)

    expect(turn).toMatchObject({ phase: 'playing', snippetUrl: itunesPreview(itunesMalamente, 1386337708) })
  })

  it('falls back to Deezer when iTunes has no studio recording', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Tool Sober'), itunesSober)
    transport.respond(deezerSearch('Tool Sober'), deezerSober)

    const turn = await playOneTurn(deckOf('Sober', 1993, 'Tool'), transport)

    expect(turn).toMatchObject({
      phase: 'playing',
      snippetUrl: deezerSober.data.find((track) => track.id === 722093132)?.preview,
    })
  })

  it('never queries Deezer when iTunes has a studio recording', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Eric Clapton Layla'), itunesLayla)

    await playOneTurn(deckOf('Layla', 1970, 'Eric Clapton'), transport)

    expect(transport.requests.filter(isDeezer)).toEqual([])
  })

  it('treats a Song as Silent when both providers only have covers, tributes and live versions', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Garth Brooks Friends in Low Places'), itunesFriendsInLowPlaces)
    transport.respond(deezerSearch('Garth Brooks Friends in Low Places'), deezerFriendsInLowPlaces)

    const turn = await playOneTurn(deckOf('Friends in Low Places', 1990, 'Garth Brooks'), transport)

    expect(turn).toEqual({ phase: 'exhausted' })
    expect(transport.requests).toContain(deezerSearch('Garth Brooks Friends in Low Places'))
  })

  it('looks a matched Song up again by its cached iTunes id without searching within the same Game', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Queen Bohemian Rhapsody'), itunesBohemianRhapsody)
    transport.respond('https://itunes.apple.com/lookup?id=6781027645&country=ES', itunesBohemianRhapsodyLookup)
    const clock = new FakeClock()
    const game = createGame({
      includedDecks: singleIncludedDeck(deckOf('Bohemian Rhapsody', 1975, 'Queen')),
      transport,
      storage: new InMemoryStorage(),
      random: fixedRandom(0),
      clock,
    })
    const firstTurn = pressNextSong(game)
    await clock.run(6000)
    await firstTurn
    game.reveal()
    game.reshuffle()

    const secondTurn = pressNextSong(game)
    await clock.run(6000)
    await secondTurn

    expect(game.turn).toMatchObject({ phase: 'playing', snippetUrl: itunesBohemianRhapsodyLookup.results[0].previewUrl })
    expect(transport.requests.filter(isSearch)).toHaveLength(1)
  })

  it('looks a matched Song up again by its cached iTunes id without searching in a new Game on the same storage', async () => {
    const storage = new InMemoryStorage()
    const deck = deckOf('Bohemian Rhapsody', 1975, 'Queen')
    const firstTransport = new FakeTransport()
    firstTransport.respond(itunesSearch('Queen Bohemian Rhapsody'), itunesBohemianRhapsody)
    await playOneTurn(deck, firstTransport, storage)
    const laterTransport = new FakeTransport()
    laterTransport.respond('https://itunes.apple.com/lookup?id=6781027645&country=ES', itunesBohemianRhapsodyLookup)

    const turn = await playOneTurn(deck, laterTransport, storage)

    expect(turn).toMatchObject({ phase: 'playing', snippetUrl: itunesBohemianRhapsodyLookup.results[0].previewUrl })
    expect(laterTransport.requests.filter(isSearch)).toEqual([])
  })

  it('reuses the cached iTunes id for the same artist and title under a different or missing Spotify link', async () => {
    const storage = new InMemoryStorage()
    const firstTransport = new FakeTransport()
    firstTransport.respond(itunesSearch('Queen Bohemian Rhapsody'), itunesBohemianRhapsody)
    await playOneTurn(deckOf('Bohemian Rhapsody', 1975, 'Queen'), firstTransport, storage)
    const laterTransport = new FakeTransport()
    laterTransport.respond('https://itunes.apple.com/lookup?id=6781027645&country=ES', itunesBohemianRhapsodyLookup)

    const turn = await playOneTurn(
      'type,url,top,center,bottom\nsong,,bohemian  rhapsody,1975,QUEEN\n',
      laterTransport,
      storage,
    )

    expect(turn).toMatchObject({ phase: 'playing', snippetUrl: itunesBohemianRhapsodyLookup.results[0].previewUrl })
    expect(laterTransport.requests.filter(isSearch)).toEqual([])
  })

  it('fetches a fresh Deezer Snippet by its cached id without searching', async () => {
    const storage = new InMemoryStorage()
    const deck = deckOf('Sober', 1993, 'Tool')
    const firstTransport = new FakeTransport()
    firstTransport.respond(itunesSearch('Tool Sober'), itunesSober)
    firstTransport.respond(deezerSearch('Tool Sober'), deezerSober)
    await playOneTurn(deck, firstTransport, storage)
    const laterTransport = new FakeTransport()
    laterTransport.respond('https://api.deezer.com/track/722093132?output=jsonp', deezerSoberTrack)

    const turn = await playOneTurn(deck, laterTransport, storage)

    expect(turn).toMatchObject({ phase: 'playing', snippetUrl: deezerSoberTrack.preview })
    expect(laterTransport.requests.filter(isSearch)).toEqual([])
  })

  it('never writes a Snippet audio URL to storage', async () => {
    const storage = new InMemoryStorage()
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Queen Bohemian Rhapsody'), itunesBohemianRhapsody)
    transport.respond(itunesSearch('Tool Sober'), itunesSober)
    transport.respond(deezerSearch('Tool Sober'), deezerSober)

    await playOneTurn(deckOf('Bohemian Rhapsody', 1975, 'Queen'), transport, storage)
    await playOneTurn(deckOf('Sober', 1993, 'Tool', '5wNFZ4rUuRJSWHg2aCsk2f'), transport, storage)

    expect(storage.storedValues().length).toBeGreaterThan(0)
    expect(storage.storedValues().filter((value) => /audio-ssl\.itunes|dzcdn/.test(value))).toEqual([])
  })

  it('searches again when the cached Deezer track no longer exists', async () => {
    const storage = new InMemoryStorage()
    const deck = deckOf('Sober', 1993, 'Tool')
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Tool Sober'), itunesSober)
    transport.respond(deezerSearch('Tool Sober'), deezerSober)
    await playOneTurn(deck, transport, storage)
    transport.respond('https://api.deezer.com/track/722093132?output=jsonp', {
      error: { type: 'DataException', message: 'no data', code: 800 },
    })

    const turn = await playOneTurn(deck, transport, storage)

    expect(turn).toMatchObject({
      phase: 'playing',
      snippetUrl: deezerSober.data.find((track) => track.id === 722093132)?.preview,
    })
  })

  it('searches again when the cached provider id is unreadable', async () => {
    const storage = new InMemoryStorage()
    storage.set('snippetSource:["eric clapton","layla"]', '{not json')
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Eric Clapton Layla'), itunesLayla)

    const turn = await playOneTurn(deckOf('Layla', 1970, 'Eric Clapton'), transport, storage)

    expect(turn).toMatchObject({ phase: 'playing', snippetUrl: itunesPreview(itunesLayla, 1440912844) })
  })
})
