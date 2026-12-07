import { describe, expect, it } from 'vitest'
import defaultDeckCsv from './default-deck.csv?raw'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom } from './fakes'
import itunesBohemianRhapsody from './fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { createGame } from './game'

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

    expect(game.turn).toEqual({ phase: 'playing', snippetUrl: BOHEMIAN_RHAPSODY_SNIPPET })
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
