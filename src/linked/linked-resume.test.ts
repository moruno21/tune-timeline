import { describe, expect, it } from 'vitest'
import { createBoard } from '../board/board'
import { FakeClock, FakeSnippetFinder, InMemoryStorage, fixedRandom, singleIncludedDeck, startPhoneGame } from '../game/fakes'
import { InMemoryLinkedGameDatabase } from './in-memory-linked-game-store'
import { hostLinkedGame, joinLinkedGame, type JoinResult, type LinkedGuest, type LinkedPlayer } from './linked-game'
import { forgetLinkedSession, rememberLinkedSession, resumeLinkedGame } from './linked-resume'

const SONG_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen`

function joinedGuest(result: JoinResult): LinkedGuest {
  if (result.outcome !== 'joined') throw new Error(`Expected to join, got ${result.outcome}`)
  return result.guest
}

async function table() {
  const database = new InMemoryLinkedGameDatabase()
  const hostStorage = new InMemoryStorage()
  const host = await hostLinkedGame({ store: database.connect('host-uid'), random: fixedRandom(0), now: () => 0 })
  rememberLinkedSession(hostStorage, host)
  await host.setName('Ana')
  const guestStorage = new InMemoryStorage()
  const board = createBoard({ storage: guestStorage, random: fixedRandom(0.3) })
  board.startNew()
  const guest = joinedGuest(
    await joinLinkedGame({ store: database.connect('guest-uid'), board, joinCode: host.joinCode, name: 'Bea' }),
  )
  rememberLinkedSession(guestStorage, guest)
  return { database, host, hostStorage, guest, guestStorage }
}

describe('Resuming a Linked Game after a reload', () => {
  it('resumes a Guest as the same player, without a duplicate entry', async () => {
    const { database, host, guestStorage } = await table()

    const resumed = await resumeLinkedGame({ storage: guestStorage, connect: async () => database.connect('guest-uid') })

    expect(resumed?.role).toBe('guest')
    expect(resumed?.session.joinCode).toBe(host.joinCode)
    let players: LinkedPlayer[] = []
    host.subscribePlayers((current) => (players = current))
    expect(players).toEqual([
      { name: 'Ana', host: true },
      { name: 'Bea', host: false },
    ])
  })

  it('resumes the Host driving the same Linked Game', async () => {
    const { database, host, hostStorage } = await table()

    const resumed = await resumeLinkedGame({ storage: hostStorage, connect: async () => database.connect('host-uid') })

    expect(resumed).toMatchObject({ role: 'host', started: false })
    expect(resumed?.session.joinCode).toBe(host.joinCode)
  })

  it('tells a resumed Host its Linked Game had already started', async () => {
    const { database, host, hostStorage } = await table()
    const game = startPhoneGame(
      {
        includedDecks: singleIncludedDeck(SONG_DECK_CSV),
        snippetFinder: new FakeSnippetFinder(),
        storage: new InMemoryStorage(),
        random: fixedRandom(0),
        clock: new FakeClock(),
      },
      { linked: true },
    )
    host.mirror(game)

    const resumed = await resumeLinkedGame({ storage: hostStorage, connect: async () => database.connect('host-uid') })

    expect(resumed).toMatchObject({ role: 'host', started: true })
  })

  it('never connects when the phone remembers no Linked Game', async () => {
    const database = new InMemoryLinkedGameDatabase()

    const resumed = await resumeLinkedGame({ storage: new InMemoryStorage(), connect: async () => database.connect() })

    expect(resumed).toBeUndefined()
    expect(database.connectionCount).toBe(0)
  })

  it('does not resume a Linked Game the player left', async () => {
    const { database, guestStorage } = await table()

    forgetLinkedSession(guestStorage)

    expect(
      await resumeLinkedGame({ storage: guestStorage, connect: async () => database.connect('guest-uid') }),
    ).toBeUndefined()
  })

  it('forgets a Linked Game that no longer exists', async () => {
    const { database, host, guestStorage } = await table()
    await database.connect('host-uid').write(`games/${host.joinCode}`, null)

    const resumed = await resumeLinkedGame({ storage: guestStorage, connect: async () => database.connect('guest-uid') })
    const connections = database.connectionCount
    const resumedAgain = await resumeLinkedGame({ storage: guestStorage, connect: async () => database.connect('guest-uid') })

    expect(resumed).toBeUndefined()
    expect(resumedAgain).toBeUndefined()
    expect(database.connectionCount).toBe(connections)
  })

  it('does not resume a Guest into a Linked Game its Host ended', async () => {
    const { database, host, guestStorage } = await table()

    await host.leave()

    expect(
      await resumeLinkedGame({ storage: guestStorage, connect: async () => database.connect('guest-uid') }),
    ).toBeUndefined()
  })

  it('does not resume as a player the Linked Game does not know', async () => {
    const { database, guestStorage, hostStorage } = await table()

    expect(
      await resumeLinkedGame({ storage: guestStorage, connect: async () => database.connect('stranger-uid') }),
    ).toBeUndefined()
    expect(
      await resumeLinkedGame({ storage: hostStorage, connect: async () => database.connect('stranger-uid') }),
    ).toBeUndefined()
  })
})
