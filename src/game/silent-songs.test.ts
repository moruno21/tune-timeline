import { describe, expect, it } from 'vitest'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck } from './fakes'
import { createGame, type Game, type Turn } from './game'

const DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C`

const itunesSearch = (letter: string) =>
  `https://itunes.apple.com/search?${new URLSearchParams({ term: `Artist ${letter} Song ${letter}`, country: 'ES', entity: 'song', limit: '10' })}`

const deezerSearch = (letter: string) =>
  `https://api.deezer.com/search?${new URLSearchParams({ q: `Artist ${letter} Song ${letter}`, limit: '10', output: 'jsonp' })}`

const snippetOf = (letter: string) => `https://snippets.example/${letter}.m4a`

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function respondFound(transport: FakeTransport, letter: string) {
  const track = {
    trackId: letter.charCodeAt(0),
    artistName: `Artist ${letter}`,
    trackName: `Song ${letter}`,
    collectionName: `Album ${letter}`,
    releaseDate: '1990-01-01T12:00:00Z',
    previewUrl: snippetOf(letter),
  }
  transport.respond(itunesSearch(letter), { results: [track] })
  transport.respond(`https://itunes.apple.com/lookup?id=${track.trackId}&country=ES`, { results: [track] })
}

function respondSilent(transport: FakeTransport, letter: string) {
  transport.respond(itunesSearch(letter), { results: [] })
  transport.respond(deezerSearch(letter), { data: [] })
}

function setup(transport: FakeTransport, storage = new InMemoryStorage()) {
  const clock = new FakeClock()
  const game = createGame({ includedDecks: singleIncludedDeck(DECK_CSV), transport, storage, random: fixedRandom(0), clock })
  const turns: Turn[] = []
  game.subscribe((turn) => turns.push(turn))
  return { game, clock, storage, turns }
}

async function playTurn(game: Game, clock: FakeClock) {
  const turnStarted = game.nextSong()
  await settle()
  await clock.run(6000)
  await turnStarted
}

async function revealedTitle(game: Game, clock: FakeClock) {
  await playTurn(game, clock)
  game.reveal()
  return game.turn.phase === 'revealed' ? game.turn.card.title : undefined
}

describe('Silent Songs', () => {
  it('skips a Song with no Snippet on either provider and plays the following one', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondFound(transport, 'B')
    const { game, clock } = setup(transport)

    await playTurn(game, clock)

    expect(game.turn).toMatchObject({ phase: 'playing', snippetUrl: snippetOf('B'), playback: 'running', take: 1 })
  })

  it('never draws a Silent Song again, also in a new Game on the same storage', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondFound(transport, 'B')
    respondFound(transport, 'C')
    const firstSession = setup(transport)
    await revealedTitle(firstSession.game, firstSession.clock)
    const { game, clock } = setup(transport, firstSession.storage)
    game.reshuffle()

    const titles = [await revealedTitle(game, clock), await revealedTitle(game, clock)]
    await game.nextSong()

    expect(titles.sort()).toEqual(['Song B', 'Song C'])
    expect(game.turn).toEqual({ phase: 'exhausted' })
  })

  it('lists every Silent Song with its artist, title and year, also in a new Game on the same storage', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondSilent(transport, 'B')
    respondFound(transport, 'C')
    const firstSession = setup(transport)
    await playTurn(firstSession.game, firstSession.clock)

    const { game } = setup(transport, firstSession.storage)

    expect(game.silentSongs).toEqual([
      { artist: 'Artist A', title: 'Song A', year: 1961 },
      { artist: 'Artist B', title: 'Song B', year: 1972 },
    ])
  })

  it('has no Silent Songs before any is found', () => {
    const { game } = setup(new FakeTransport())

    expect(game.silentSongs).toEqual([])
  })

  it('renders nothing about a skipped Song', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondFound(transport, 'B')
    const { game, clock, turns } = setup(transport)

    await revealedTitle(game, clock)

    expect(JSON.stringify(turns)).not.toMatch(/Song A|Artist A|1961|snippets\.example\/A/)
  })
})

describe('No connection', () => {
  function failingTransport() {
    const transport = new FakeTransport()
    transport.fail(itunesSearch('A'))
    transport.fail(deezerSearch('A'))
    return transport
  }

  it('shows the no-connection state when the providers cannot be reached from the home screen', async () => {
    const { game, clock } = setup(failingTransport())

    await playTurn(game, clock)

    expect(game.turn).toEqual({ phase: 'offline' })
    expect(game.silentSongs).toEqual([])
  })

  it('shows the no-connection state when the providers cannot be reached from the Card', async () => {
    const transport = new FakeTransport()
    respondFound(transport, 'A')
    transport.fail(itunesSearch('B'))
    transport.fail(deezerSearch('B'))
    const { game, clock } = setup(transport)
    await revealedTitle(game, clock)

    await playTurn(game, clock)

    expect(game.turn).toEqual({ phase: 'offline' })
  })

  it('plays the same Song once the connection is back', async () => {
    const transport = failingTransport()
    const { game, clock } = setup(transport)
    await playTurn(game, clock)
    respondFound(transport, 'A')

    expect(await revealedTitle(game, clock)).toBe('Song A')
    expect(game.silentSongs).toEqual([])
  })

  it('does not mark a Song as Silent when iTunes cannot be reached and Deezer has nothing', async () => {
    const transport = new FakeTransport()
    transport.fail(itunesSearch('A'))
    transport.respond(deezerSearch('A'), { data: [] })
    const { game, clock } = setup(transport)

    await playTurn(game, clock)

    expect(game.turn).toEqual({ phase: 'offline' })
    expect(game.silentSongs).toEqual([])
  })

  it('does not mark a Song as Silent when iTunes has nothing and Deezer answers with an error', async () => {
    const transport = new FakeTransport()
    transport.respond(itunesSearch('A'), { results: [] })
    transport.respond(deezerSearch('A'), { error: { type: 'Exception', message: 'Quota limit exceeded', code: 4 } })
    const { game, clock } = setup(transport)

    await playTurn(game, clock)

    expect(game.turn).toEqual({ phase: 'offline' })
    expect(game.silentSongs).toEqual([])
  })

  it('falls back to Deezer when iTunes cannot be reached', async () => {
    const transport = new FakeTransport()
    transport.fail(itunesSearch('A'))
    transport.respond(deezerSearch('A'), {
      data: [{ id: 1, title: 'Song A', artist: { name: 'Artist A' }, album: { title: 'Album A' }, preview: snippetOf('A') }],
    })
    const { game, clock } = setup(transport)

    await playTurn(game, clock)

    expect(game.turn).toMatchObject({ phase: 'playing', snippetUrl: snippetOf('A') })
  })
})

describe('Next Song prefetch', () => {
  it('looks up the next Snippet on the home screen before the player taps, one Song ahead', async () => {
    const transport = new FakeTransport()
    respondFound(transport, 'A')
    respondFound(transport, 'B')
    setup(transport)

    await settle()

    expect(transport.requests).toEqual([itunesSearch('A')])
  })

  it('skips Silent Songs on the home screen before the player taps', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondFound(transport, 'B')
    respondFound(transport, 'C')
    const { game } = setup(transport)

    await settle()

    expect(transport.requests).toEqual([itunesSearch('A'), deezerSearch('A'), itunesSearch('B')])
    expect(game.silentSongs).toEqual([{ artist: 'Artist A', title: 'Song A', year: 1961 }])
  })

  it('looks up the next Snippet on the Card, one Song ahead', async () => {
    const transport = new FakeTransport()
    respondFound(transport, 'A')
    respondFound(transport, 'B')
    respondFound(transport, 'C')
    const { game, clock } = setup(transport)
    await revealedTitle(game, clock)

    await settle()

    expect(transport.requests).toEqual([itunesSearch('A'), itunesSearch('B')])
  })

  it('plays the prefetched Snippet without looking it up again', async () => {
    const transport = new FakeTransport()
    respondFound(transport, 'A')
    const { game, clock } = setup(transport)
    await settle()

    await playTurn(game, clock)

    expect(game.turn).toMatchObject({ phase: 'playing', snippetUrl: snippetOf('A') })
    expect(transport.requests).toEqual([itunesSearch('A')])
  })

  it('looks the Snippet up again on tap when the prefetch found no connection', async () => {
    const transport = new FakeTransport()
    transport.fail(itunesSearch('A'))
    transport.fail(deezerSearch('A'))
    const { game, clock } = setup(transport)
    await settle()
    respondFound(transport, 'A')

    await playTurn(game, clock)

    expect(game.turn).toMatchObject({ phase: 'playing', snippetUrl: snippetOf('A') })
  })

  it('goes straight to the exhausted screen when every remaining Song turns out Silent', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondSilent(transport, 'B')
    respondSilent(transport, 'C')
    const { game } = setup(transport)
    await settle()

    await game.nextSong()

    expect(game.turn).toEqual({ phase: 'exhausted' })
  })
})
