import { describe, expect, it } from 'vitest'
import defaultDeckCsv from './default-deck.csv?raw'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom } from './fakes'
import itunesBohemianRhapsody from './fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { createGame, type Game } from './game'

const BOHEMIAN_RHAPSODY_SEARCH =
  'https://itunes.apple.com/search?term=Queen+Bohemian+Rhapsody&country=ES&entity=song&limit=10'
const BOHEMIAN_RHAPSODY_SNIPPET =
  'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/44/10/de/4410de9b-4b10-c763-baf8-c4911c032248/mzaf_3700911105004619705.plus.aac.p.m4a'

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function setup() {
  const transport = new FakeTransport()
  transport.respond(BOHEMIAN_RHAPSODY_SEARCH, itunesBohemianRhapsody)
  const clock = new FakeClock()
  const game = createGame({
    deckCsv: defaultDeckCsv,
    transport,
    storage: new InMemoryStorage(),
    random: fixedRandom(0),
    clock,
  })
  return { game, clock }
}

async function startPlaying(game: Game, clock: FakeClock) {
  const turnStarted = game.nextSong()
  clock.advance(3000)
  await turnStarted
}

describe('Game', () => {
  it('starts idle', () => {
    const { game } = setup()

    expect(game.turn).toEqual({ phase: 'idle' })
  })

  it('counts down without revealing the Song before the Snippet plays', async () => {
    const { game, clock } = setup()

    game.nextSong()
    await settle()
    clock.advance(2999)
    await settle()

    expect(game.turn).toEqual({ phase: 'countdown' })
  })

  it('plays the Snippet of a Default Deck Song found on iTunes once the 3-second countdown ends', async () => {
    const { game, clock } = setup()

    game.nextSong()
    await settle()
    clock.advance(3000)
    await settle()

    expect(game.turn).toEqual({ phase: 'playing', snippetUrl: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'running', take: 1 })
  })

  it('pauses the Snippet on "Parar"', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)

    game.pause()

    expect(game.turn).toMatchObject({ phase: 'playing', playback: 'paused', take: 1 })
  })

  it('resumes the paused Snippet from the same position on "Seguir"', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)
    game.pause()

    game.resume()

    expect(game.turn).toMatchObject({ phase: 'playing', playback: 'running', take: 1 })
  })

  it('stays on the playing screen when the Snippet ends on its own', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)

    game.snippetEnded()

    expect(game.turn).toEqual({ phase: 'playing', snippetUrl: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'ended', take: 1 })
  })

  it.each([
    ['playing', () => {}],
    ['paused', (game: Game) => game.pause()],
    ['ended', (game: Game) => game.snippetEnded()],
  ])('restarts the Snippet from its start on "Repetir" when %s', async (_, reachPlayback) => {
    const { game, clock } = setup()
    await startPlaying(game, clock)
    reachPlayback(game)

    game.replay()

    expect(game.turn).toEqual({ phase: 'playing', snippetUrl: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'running', take: 2 })
  })

  it('reveals the Card with the Song\'s artist, year and title on "Ver carta"', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)

    game.reveal()

    expect(game.turn).toEqual({
      phase: 'revealed',
      card: { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' },
    })
  })

  it('starts the next countdown from the Card on "Siguiente canción"', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)
    game.reveal()

    game.nextSong()

    expect(game.turn).toEqual({ phase: 'countdown' })
  })

  it('ignores "Siguiente canción" while a countdown is already running', async () => {
    const transport = new FakeTransport()
    transport.respond(BOHEMIAN_RHAPSODY_SEARCH, itunesBohemianRhapsody)
    const clock = new FakeClock()
    const game = createGame({
      deckCsv: defaultDeckCsv,
      transport,
      storage: new InMemoryStorage(),
      random: fixedRandom(0, 0.3),
      clock,
    })

    const firstTurn = game.nextSong()
    game.nextSong()
    clock.advance(3000)
    await firstTurn
    await settle()
    game.reveal()

    expect(game.turn).toEqual({
      phase: 'revealed',
      card: { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' },
    })
  })

  it('shows the no-connection state when no provider can be reached', async () => {
    const clock = new FakeClock()
    const game = createGame({
      deckCsv: defaultDeckCsv,
      transport: new FakeTransport(),
      storage: new InMemoryStorage(),
      random: fixedRandom(0),
      clock,
    })

    const turnFinished = game.nextSong()
    clock.advance(3000)
    await turnFinished

    expect(game.turn).toEqual({ phase: 'offline' })
  })
})

const SMALL_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C
song,https://open.spotify.com/track/DDDDDDDDDDDDDDDDDDDDDD,Song D,1994,Artist D`

const SMALL_DECK_TITLES = ['Song A', 'Song B', 'Song C', 'Song D']

function smallDeckTransport() {
  const transport = new FakeTransport()
  for (const letter of ['A', 'B', 'C', 'D']) {
    const query = new URLSearchParams({
      term: `Artist ${letter} Song ${letter}`,
      country: 'ES',
      entity: 'song',
      limit: '10',
    })
    const track = {
      trackId: letter.charCodeAt(0),
      artistName: `Artist ${letter}`,
      trackName: `Song ${letter}`,
      collectionName: `Album ${letter}`,
      releaseDate: '1990-01-01T12:00:00Z',
      previewUrl: `https://snippets.example/${letter}.m4a`,
    }
    transport.respond(`https://itunes.apple.com/search?${query}`, { results: [track] })
    transport.respond(`https://itunes.apple.com/lookup?id=${track.trackId}&country=ES`, { results: [track] })
  }
  return transport
}

function seededRandom(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

function setupSmallDeck(storage = new InMemoryStorage(), random = seededRandom(42)) {
  const clock = new FakeClock()
  const game = createGame({ deckCsv: SMALL_DECK_CSV, transport: smallDeckTransport(), storage, random, clock })
  return { game, clock, storage }
}

async function drawTitle(game: Game, clock: FakeClock): Promise<string | undefined> {
  await startPlaying(game, clock)
  game.reveal()
  return game.turn.phase === 'revealed' ? game.turn.card.title : undefined
}

async function drawTitles(game: Game, clock: FakeClock, count: number): Promise<(string | undefined)[]> {
  const titles = []
  for (let drawn = 0; drawn < count; drawn++) titles.push(await drawTitle(game, clock))
  return titles
}

describe('Draw order', () => {
  it('draws every Song of the Deck exactly once', async () => {
    const { game, clock } = setupSmallDeck()

    const titles = await drawTitles(game, clock, 4)

    expect([...titles].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('continues the same draw order after the app is reloaded', async () => {
    const firstSession = setupSmallDeck()
    const titlesBeforeReload = await drawTitles(firstSession.game, firstSession.clock, 2)
    const reloaded = setupSmallDeck(firstSession.storage, seededRandom(7))

    const titlesAfterReload = await drawTitles(reloaded.game, reloaded.clock, 2)

    expect([...titlesBeforeReload, ...titlesAfterReload].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('reports the Deck as exhausted on "Siguiente canción" from the Card after the last Song', async () => {
    const { game, clock } = setupSmallDeck()
    await drawTitles(game, clock, 4)

    await game.nextSong()

    expect(game.turn).toEqual({ phase: 'exhausted' })
  })

  it('reports the Deck as exhausted on "Siguiente canción" while the last Song is playing', async () => {
    const { game, clock } = setupSmallDeck()
    await drawTitles(game, clock, 3)
    await startPlaying(game, clock)

    await game.nextSong()

    expect(game.turn).toEqual({ phase: 'exhausted' })
  })

  it('reports the Deck as exhausted on "Siguiente canción" from the home screen after a reload', async () => {
    const firstSession = setupSmallDeck()
    await drawTitles(firstSession.game, firstSession.clock, 4)
    const { game } = setupSmallDeck(firstSession.storage)

    await game.nextSong()

    expect(game.turn).toEqual({ phase: 'exhausted' })
  })

  it('goes back home with a fresh draw order of every Song on "Barajar de nuevo" from the exhausted screen', async () => {
    const { game, clock } = setupSmallDeck()
    await drawTitles(game, clock, 4)
    await game.nextSong()

    game.reshuffle()

    expect(game.turn).toEqual({ phase: 'idle' })
    expect([...(await drawTitles(game, clock, 4))].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('creates a fresh draw order of every Song on "Barajar de nuevo" from settings mid-Deck', async () => {
    const firstSession = setupSmallDeck()
    await drawTitles(firstSession.game, firstSession.clock, 3)
    const { game, clock } = setupSmallDeck(firstSession.storage)

    game.reshuffle()

    expect(game.turn).toEqual({ phase: 'idle' })
    expect([...(await drawTitles(game, clock, 4))].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('ignores draw order entries for Songs no longer in the Deck', async () => {
    const storage = new InMemoryStorage()
    storage.set('temazo.drawOrder', JSON.stringify(['ZZZZZZZZZZZZZZZZZZZZZZ', 'BBBBBBBBBBBBBBBBBBBBBB']))
    const { game, clock } = setupSmallDeck(storage)

    expect(await drawTitles(game, clock, 1)).toEqual(['Song B'])
  })

  it('shuffles a fresh draw order when the stored one is unreadable', async () => {
    const storage = new InMemoryStorage()
    storage.set('temazo.drawOrder', '{not json')
    const { game, clock } = setupSmallDeck(storage)

    expect([...(await drawTitles(game, clock, 4))].sort()).toEqual(SMALL_DECK_TITLES)
  })
})
