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

  it('goes back to idle when the Snippet lookup fails', async () => {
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

    expect(game.turn).toEqual({ phase: 'idle' })
  })
})
