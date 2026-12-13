import { describe, expect, it } from 'vitest'
import { parseDeck, type Song } from './deck'
import { FakeTransport, InMemoryStorage } from '../fakes'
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
import { createItunesDeezerSnippetFinder } from './snippets'

type ItunesFixture = { results: { trackId: number; previewUrl?: string }[] }

const itunesSearch = (term: string) =>
  `https://itunes.apple.com/search?${new URLSearchParams({ term, country: 'ES', entity: 'song', limit: '10' })}`

const deezerSearch = (q: string) => `https://api.deezer.com/search?${new URLSearchParams({ q, limit: '10', output: 'jsonp' })}`

const isSearch = (url: string) => url.includes('/search?')

const isDeezer = (url: string) => url.startsWith('https://api.deezer.com/')

const isProviderLookup = (url: string) =>
  url.startsWith('https://itunes.apple.com/lookup?') || url.startsWith('https://api.deezer.com/track/')

const itunesPreview = (fixture: ItunesFixture, trackId: number) =>
  fixture.results.find((result) => result.trackId === trackId)?.previewUrl

const songOf = (title: string, year: number, artist: string, spotifyLink = 'https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv'): Song =>
  parseDeck(`type,url,top,center,bottom\nsong,${spotifyLink},${title},${year},${artist}\n`).songs[0]

const findSnippet = (song: Song, transport: FakeTransport, storage = new InMemoryStorage()) =>
  createItunesDeezerSnippetFinder(transport, storage).find(song)

describe('Snippet lookup', () => {
  it('picks the earliest studio recording, skipping live versions and live albums', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Eric Clapton Layla'), itunesLayla)

    const lookup = await findSnippet(songOf('Layla', 1970, 'Eric Clapton'), transport)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: itunesPreview(itunesLayla, 1440912844) })
  })

  it('ignores featured collaborators and rejects remixes when matching the artist', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Luis Fonsi Despacito'), itunesDespacito)

    const lookup = await findSnippet(songOf('Despacito', 2017, 'Luis Fonsi'), transport)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: itunesPreview(itunesDespacito, 1447401620) })
  })

  it('matches the artist regardless of case and accents', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Rosalia Malamente'), itunesMalamente)

    const lookup = await findSnippet(songOf('Malamente', 2018, 'Rosalia'), transport)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: itunesPreview(itunesMalamente, 1386337708) })
  })

  it('falls back to Deezer when iTunes has no studio recording', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Tool Sober'), itunesSober)
    transport.respond(deezerSearch('Tool Sober'), deezerSober)

    const lookup = await findSnippet(songOf('Sober', 1993, 'Tool'), transport)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: deezerSober.data.find((track) => track.id === 722093132)?.preview })
  })

  it('falls back to Deezer when iTunes cannot be reached', async () => {
    const transport = new FakeTransport()
    transport.fail(itunesSearch('Tool Sober'))
    transport.respond(deezerSearch('Tool Sober'), deezerSober)

    const lookup = await findSnippet(songOf('Sober', 1993, 'Tool'), transport)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: deezerSober.data.find((track) => track.id === 722093132)?.preview })
  })

  it('never queries Deezer when iTunes has a studio recording', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Eric Clapton Layla'), itunesLayla)

    await findSnippet(songOf('Layla', 1970, 'Eric Clapton'), transport)

    expect(transport.requests.filter(isDeezer)).toEqual([])
  })

  it('reports the Snippet missing when both providers only have covers, tributes and live versions', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Garth Brooks Friends in Low Places'), itunesFriendsInLowPlaces)
    transport.respond(deezerSearch('Garth Brooks Friends in Low Places'), deezerFriendsInLowPlaces)

    const lookup = await findSnippet(songOf('Friends in Low Places', 1990, 'Garth Brooks'), transport)

    expect(lookup).toEqual({ kind: 'missing' })
    expect(transport.requests).toContain(deezerSearch('Garth Brooks Friends in Low Places'))
  })

  it('reports the providers unreachable when neither can be reached', async () => {
    const transport = new FakeTransport()
    transport.fail(itunesSearch('Tool Sober'))
    transport.fail(deezerSearch('Tool Sober'))

    const lookup = await findSnippet(songOf('Sober', 1993, 'Tool'), transport)

    expect(lookup).toEqual({ kind: 'unreachable' })
  })

  it('reports the providers unreachable, not the Snippet missing, when iTunes cannot be reached and Deezer has nothing', async () => {
    const transport = new FakeTransport()
    transport.fail(itunesSearch('Tool Sober'))
    transport.respond(deezerSearch('Tool Sober'), { data: [] })

    const lookup = await findSnippet(songOf('Sober', 1993, 'Tool'), transport)

    expect(lookup).toEqual({ kind: 'unreachable' })
  })

  it('reports the providers unreachable, not the Snippet missing, when iTunes has nothing and Deezer answers with an error', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Tool Sober'), { results: [] })
    transport.respond(deezerSearch('Tool Sober'), {
      error: { type: 'Exception', message: 'Quota limit exceeded', code: 4 },
    })

    const lookup = await findSnippet(songOf('Sober', 1993, 'Tool'), transport)

    expect(lookup).toEqual({ kind: 'unreachable' })
  })

  it('looks a matched Song up again by its cached iTunes id without searching', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Queen Bohemian Rhapsody'), itunesBohemianRhapsody)
    transport.respond('https://itunes.apple.com/lookup?id=6781027645&country=ES', itunesBohemianRhapsodyLookup)
    const finder = createItunesDeezerSnippetFinder(transport, new InMemoryStorage())
    const song = songOf('Bohemian Rhapsody', 1975, 'Queen')
    await finder.find(song)

    const lookup = await finder.find(song)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: itunesBohemianRhapsodyLookup.results[0].previewUrl })
    expect(transport.requests.filter(isSearch)).toHaveLength(1)
  })

  it('looks a matched Song up again by its cached iTunes id without searching from a new finder on the same storage', async () => {
    const storage = new InMemoryStorage()
    const song = songOf('Bohemian Rhapsody', 1975, 'Queen')
    const firstTransport = new FakeTransport()
    firstTransport.respond(itunesSearch('Queen Bohemian Rhapsody'), itunesBohemianRhapsody)
    await findSnippet(song, firstTransport, storage)
    const laterTransport = new FakeTransport()
    laterTransport.respond('https://itunes.apple.com/lookup?id=6781027645&country=ES', itunesBohemianRhapsodyLookup)

    const lookup = await findSnippet(song, laterTransport, storage)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: itunesBohemianRhapsodyLookup.results[0].previewUrl })
    expect(laterTransport.requests.filter(isSearch)).toEqual([])
  })

  it('reuses the cached iTunes id for the same artist and title under a different or missing Spotify link', async () => {
    const storage = new InMemoryStorage()
    const firstTransport = new FakeTransport()
    firstTransport.respond(itunesSearch('Queen Bohemian Rhapsody'), itunesBohemianRhapsody)
    await findSnippet(songOf('Bohemian Rhapsody', 1975, 'Queen'), firstTransport, storage)
    const laterTransport = new FakeTransport()
    laterTransport.respond('https://itunes.apple.com/lookup?id=6781027645&country=ES', itunesBohemianRhapsodyLookup)

    const lookup = await findSnippet(songOf('bohemian  rhapsody', 1975, 'QUEEN', ''), laterTransport, storage)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: itunesBohemianRhapsodyLookup.results[0].previewUrl })
    expect(laterTransport.requests.filter(isSearch)).toEqual([])
  })

  it('fetches a fresh Deezer Snippet by its cached id without searching', async () => {
    const storage = new InMemoryStorage()
    const song = songOf('Sober', 1993, 'Tool')
    const firstTransport = new FakeTransport()
    firstTransport.respond(itunesSearch('Tool Sober'), itunesSober)
    firstTransport.respond(deezerSearch('Tool Sober'), deezerSober)
    await findSnippet(song, firstTransport, storage)
    const laterTransport = new FakeTransport()
    laterTransport.respond('https://api.deezer.com/track/722093132?output=jsonp', deezerSoberTrack)

    const lookup = await findSnippet(song, laterTransport, storage)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: deezerSoberTrack.preview })
    expect(laterTransport.requests.filter(isSearch)).toEqual([])
  })

  it('stores the provider id under the Song id and never writes a Snippet audio URL to storage', async () => {
    const storage = new InMemoryStorage()
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Queen Bohemian Rhapsody'), itunesBohemianRhapsody)
    transport.respond(itunesSearch('Tool Sober'), itunesSober)
    transport.respond(deezerSearch('Tool Sober'), deezerSober)
    const finder = createItunesDeezerSnippetFinder(transport, storage)

    await finder.find(songOf('Bohemian Rhapsody', 1975, 'Queen'))
    await finder.find(songOf('Sober', 1993, 'Tool', 'https://open.spotify.com/track/5wNFZ4rUuRJSWHg2aCsk2f'))

    expect(storage.get('snippetSource:["queen","bohemian rhapsody"]')).toBe('{"provider":"itunes","id":6781027645}')
    expect(storage.get('snippetSource:["tool","sober"]')).toBe('{"provider":"deezer","id":722093132}')
    expect(storage.storedValues().filter((value) => /audio-ssl\.itunes|dzcdn/.test(value))).toEqual([])
  })

  it('searches again when the cached Deezer track no longer exists', async () => {
    const storage = new InMemoryStorage()
    const song = songOf('Sober', 1993, 'Tool')
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Tool Sober'), itunesSober)
    transport.respond(deezerSearch('Tool Sober'), deezerSober)
    await findSnippet(song, transport, storage)
    transport.respond('https://api.deezer.com/track/722093132?output=jsonp', {
      error: { type: 'DataException', message: 'no data', code: 800 },
    })

    const lookup = await findSnippet(song, transport, storage)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: deezerSober.data.find((track) => track.id === 722093132)?.preview })
  })

  it.each([
    ['invalid JSON', '{not json'],
    ['an unknown provider', '{"provider":"spotify","id":123}'],
    ['a missing id', '{"provider":"itunes"}'],
    ['a string id', '{"provider":"deezer","id":"123"}'],
    ['a fractional id', '{"provider":"itunes","id":1.5}'],
  ])('searches again when the cached Snippet source has %s', async (_, storedSource) => {
    const storage = new InMemoryStorage()
    storage.set('snippetSource:["eric clapton","layla"]', storedSource)
    const transport = new FakeTransport()
    transport.respond(itunesSearch('Eric Clapton Layla'), itunesLayla)

    const lookup = await findSnippet(songOf('Layla', 1970, 'Eric Clapton'), transport, storage)

    expect(lookup).toEqual({ kind: 'found', snippetUrl: itunesPreview(itunesLayla, 1440912844) })
    expect(transport.requests.filter(isProviderLookup)).toEqual([])
  })
})
