import { describe, expect, it } from 'vitest'
import { createBoard } from '../board/board'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck, gameSettings, pressNextSong } from '../game/fakes'
import itunesBohemianRhapsody from '../game/fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { createGame } from '../game/game'
import { InMemoryLinkedGameDatabase } from './in-memory-linked-game-store'
import { hostLinkedGame, joinLinkedGame, type JoinResult, type LinkedGuest } from './linked-game'
import type { LinkedTurn } from './linked-turn'

const BOHEMIAN_RHAPSODY_SEARCH =
  'https://itunes.apple.com/search?term=Queen+Bohemian+Rhapsody&country=ES&entity=song&limit=10'

const QUEEN_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen`

const BEFORE_2000 = { id: 'before-2000', label: '¿Antes del 2000?' }

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function joinedGuest(result: JoinResult): LinkedGuest {
  if (result.outcome !== 'joined') throw new Error(`Expected to join, got ${result.outcome}`)
  return result.guest
}

async function linkedTable(guestCount = 1) {
  const database = new InMemoryLinkedGameDatabase()
  const transport = new FakeTransport()
  transport.respond(BOHEMIAN_RHAPSODY_SEARCH, itunesBohemianRhapsody)
  const clock = new FakeClock()
  const game = createGame({
    includedDecks: singleIncludedDeck(QUEEN_DECK_CSV),
    transport,
    storage: new InMemoryStorage(),
    random: fixedRandom(0),
    clock,
  })
  const host = await hostLinkedGame({ store: database.connect(), random: fixedRandom(0), now: () => 0 })
  const stopMirroring = host.mirror(game)
  const guestTurns: LinkedTurn[][] = []
  const guests: LinkedGuest[] = []
  for (let index = 0; index < guestCount; index++) {
    const board = createBoard({
      storage: new InMemoryStorage(),
      random: fixedRandom(0.3),
    })
    board.startNew()
    const guest = joinedGuest(
      await joinLinkedGame({
        store: database.connect(`guest-${index}`),
        board,
        joinCode: host.joinCode,
        name: `Guest ${index}`,
      }),
    )
    guests.push(guest)
    const turns: LinkedTurn[] = []
    guest.subscribeTurn((turn) => turns.push(turn))
    guestTurns.push(turns)
  }
  const latest = (guest = 0) => guestTurns[guest].at(-1)
  return { database, game, clock, host, stopMirroring, latest, guestTurns, guests }
}

async function spin(game: ReturnType<typeof createGame>) {
  void pressNextSong(game)
  await settle()
}

async function playSnippet(game: ReturnType<typeof createGame>, clock: FakeClock) {
  const turnStarted = pressNextSong(game)
  await clock.run(6000)
  await turnStarted
}

describe("Guests following the Host's Turn", () => {
  it('shows every Guest the Category once the Host spins the Roulette', async () => {
    const { game, latest } = await linkedTable(2)

    await spin(game)

    expect(latest(0)).toEqual({
      phase: 'roulette',
      category: BEFORE_2000,
      difficulty: 'beginners',
    })
    expect(latest(1)).toEqual({
      phase: 'roulette',
      category: BEFORE_2000,
      difficulty: 'beginners',
    })
  })

  it('shows every Guest the Snippet phase while the Host counts down and plays the Snippet', async () => {
    const { game, clock, guestTurns } = await linkedTable()

    await playSnippet(game, clock)
    game.pause()
    game.replay()

    expect(guestTurns[0].map(({ phase }) => phase)).toEqual(['waiting', 'roulette', 'snippet'])
    expect(guestTurns[0].at(-1)).toEqual({
      phase: 'snippet',
      category: BEFORE_2000,
      difficulty: 'beginners',
    })
  })

  it("shows every Guest the Card after the Host's Reveal, with no Deck or Snippet on the Guest phone", async () => {
    const { game, clock, latest } = await linkedTable(2)
    await playSnippet(game, clock)

    game.reveal()

    const revealed = {
      phase: 'reveal',
      category: BEFORE_2000,
      difficulty: 'beginners',
      card: { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' },
    }
    expect(latest(0)).toEqual(revealed)
    expect(latest(1)).toEqual(revealed)
  })

  it("shows the Turn's Category under the Host's Difficulty", async () => {
    const { game, latest } = await linkedTable()

    void game.start(gameSettings({ difficulty: 'experts' }))
    await settle()

    expect(latest()).toEqual({
      phase: 'roulette',
      category: { id: 'exact-year', label: 'Año exacto' },
      difficulty: 'experts',
    })
  })

  it('shows a Guest joining mid-Game the current Turn', async () => {
    const { database, game, host } = await linkedTable(0)
    await spin(game)
    const board = createBoard({
      storage: new InMemoryStorage(),
      random: fixedRandom(0.3),
    })
    board.startNew()

    const guest = joinedGuest(
      await joinLinkedGame({
        store: database.connect(),
        board,
        joinCode: host.joinCode,
        name: 'Late',
      }),
    )
    let turn: LinkedTurn | undefined
    guest.subscribeTurn((current) => (turn = current))

    expect(turn).toEqual({
      phase: 'roulette',
      category: BEFORE_2000,
      difficulty: 'beginners',
    })
  })

  it("shows a Guest joining after the Reveal the Turn's Card", async () => {
    const { database, game, clock, host } = await linkedTable(0)
    await playSnippet(game, clock)
    game.reveal()
    const board = createBoard({
      storage: new InMemoryStorage(),
      random: fixedRandom(0.3),
    })
    board.startNew()

    const guest = joinedGuest(
      await joinLinkedGame({
        store: database.connect(),
        board,
        joinCode: host.joinCode,
        name: 'Late',
      }),
    )
    let turn: LinkedTurn | undefined
    guest.subscribeTurn((current) => (turn = current))

    expect(turn).toEqual({
      phase: 'reveal',
      category: BEFORE_2000,
      difficulty: 'beginners',
      card: { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' },
    })
  })

  it('shows a Guest that lost the connection a hint, and the current Turn once it returns', async () => {
    const { database, game, clock, guests, latest } = await linkedTable()
    const connection: boolean[] = []
    guests[0].subscribeConnection((connected) => connection.push(connected))
    await spin(game)

    database.setOnline('guest-0', false)
    await playSnippet(game, clock)
    game.reveal()

    expect(connection.at(-1)).toBe(false)
    expect(latest()?.phase).toBe('roulette')

    database.setOnline('guest-0', true)

    expect(connection).toEqual([true, false, true])
    expect(latest()).toEqual({
      phase: 'reveal',
      category: BEFORE_2000,
      difficulty: 'beginners',
      card: { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' },
    })
  })

  it('shows Guests the Host waiting again once it leaves the Turn', async () => {
    const { game, latest } = await linkedTable()
    await spin(game)

    game.leave()

    expect(latest()).toEqual({ phase: 'waiting' })
  })

  it('stops updating Guests once the Host stops mirroring its Game', async () => {
    const { game, latest, stopMirroring } = await linkedTable()

    stopMirroring()
    await spin(game)

    expect(latest()).toEqual({ phase: 'waiting' })
  })
})
