import { describe, expect, it } from 'vitest'
import { createBoard } from '../board/board'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck } from '../game/fakes'
import { createGame } from '../game/game'
import { InMemoryLinkedGameDatabase } from './in-memory-linked-game-store'
import {
  hostIfLinked,
  hostLinkedGame,
  joinCodeFromUrl,
  joinLinkedGame,
  joinUrl,
  type JoinResult,
  type LinkedGuest,
  type LinkedPlayer,
} from './linked-game'

function phones() {
  const database = new InMemoryLinkedGameDatabase()
  const phone = (storage = new InMemoryStorage()) => ({
    store: database.connect(),
    board: createBoard({ storage, random: fixedRandom(0.3) }),
    storage,
  })
  return { database, phone }
}

function joinedGuest(result: JoinResult): LinkedGuest {
  if (result.outcome !== 'joined') throw new Error(`Expected to join, got ${result.outcome}`)
  return result.guest
}

describe('Hosting a Linked Game', () => {
  it('yields a 4-letter Join code from the alphabet without O, I and L', async () => {
    const database = new InMemoryLinkedGameDatabase()

    const first = await hostLinkedGame({ store: database.connect(), random: fixedRandom(0) })
    const last = await hostLinkedGame({ store: database.connect(), random: fixedRandom(0.99) })
    const middle = await hostLinkedGame({ store: database.connect(), random: fixedRandom(0.5, 0.6, 0.62, 0.7) })

    expect(first.joinCode).toBe('AAAA')
    expect(last.joinCode).toBe('ZZZZ')
    expect(middle.joinCode).toBe('NQRT')
  })

  it('retries a Join code already used by a Linked Game in progress', async () => {
    const database = new InMemoryLinkedGameDatabase()
    await hostLinkedGame({ store: database.connect(), random: fixedRandom(0) })

    const second = await hostLinkedGame({ store: database.connect(), random: fixedRandom(0, 0, 0, 0, 0.05) })

    expect(second.joinCode).toBe('BBBB')
  })
})

describe('Joining a Linked Game', () => {
  it('shows the Host every joined player, its own name included', async () => {
    const { phone } = phones()
    const host = await hostLinkedGame({ store: phone().store, random: fixedRandom(0) })
    let players: LinkedPlayer[] = []
    host.subscribePlayers((current) => (players = current))

    await host.setName('Ana')
    for (const name of ['Bea', 'Carlos']) {
      const guestPhone = phone()
      guestPhone.board.startNew()
      await joinLinkedGame({ ...guestPhone, joinCode: host.joinCode, name })
    }

    expect(players).toEqual([
      { name: 'Ana', host: true },
      { name: 'Bea', host: false },
      { name: 'Carlos', host: false },
    ])
  })

  it('accepts a Join code typed in lowercase or with spaces', async () => {
    const { phone } = phones()
    const host = await hostLinkedGame({ store: phone().store, random: fixedRandom(0.5) })
    const guestPhone = phone()
    guestPhone.board.startNew()

    const result = await joinLinkedGame({ ...guestPhone, joinCode: ' nn nn ', name: 'Bea' })

    expect(host.joinCode).toBe('NNNN')
    expect(result.outcome).toBe('joined')
  })

  it('shows the Guest every player that has joined', async () => {
    const { phone } = phones()
    const host = await hostLinkedGame({ store: phone().store, random: fixedRandom(0) })
    await host.setName('Ana')
    const guestPhone = phone()
    guestPhone.board.startNew()

    const guest = joinedGuest(await joinLinkedGame({ ...guestPhone, joinCode: host.joinCode, name: 'Bea' }))
    let players: LinkedPlayer[] = []
    guest.subscribePlayers((current) => (players = current))

    expect(guest.joinCode).toBe('AAAA')
    expect(players).toEqual([
      { name: 'Ana', host: true },
      { name: 'Bea', host: false },
    ])
  })

  it('rejects an unknown Join code', async () => {
    const { phone } = phones()
    await hostLinkedGame({ store: phone().store, random: fixedRandom(0) })
    const guestPhone = phone()
    guestPhone.board.startNew()

    const result = await joinLinkedGame({ ...guestPhone, joinCode: 'BBBB', name: 'Bea' })

    expect(result).toEqual({ outcome: 'unknown-join-code' })
  })

  it('asks a Guest without a Board to create one before entering', async () => {
    const { phone } = phones()
    const host = await hostLinkedGame({ store: phone().store, random: fixedRandom(0) })
    let players: LinkedPlayer[] = []
    host.subscribePlayers((current) => (players = current))
    const guestPhone = phone()

    const withoutBoard = await joinLinkedGame({ ...guestPhone, joinCode: host.joinCode, name: 'Bea' })
    const playersBeforeBoard = players
    guestPhone.board.startNew()
    const withBoard = await joinLinkedGame({ ...guestPhone, joinCode: host.joinCode, name: 'Bea' })

    expect(withoutBoard).toEqual({ outcome: 'needs-board' })
    expect(playersBeforeBoard).toEqual([])
    expect(withBoard.outcome).toBe('joined')
    expect(players).toEqual([{ name: 'Bea', host: false }])
  })

  it.each(['AAA', 'AAAAA', 'AA/A', 'AAOA'])('rejects the malformed Join code %s', async (joinCode) => {
    const { phone } = phones()
    await hostLinkedGame({ store: phone().store, random: fixedRandom(0) })
    const guestPhone = phone()
    guestPhone.board.startNew()

    const result = await joinLinkedGame({ ...guestPhone, joinCode, name: 'Bea' })

    expect(result).toEqual({ outcome: 'unknown-join-code' })
  })

  it('lets a Guest with a Board keep it when joining', async () => {
    const { phone } = phones()
    const host = await hostLinkedGame({ store: phone().store, random: fixedRandom(0) })
    const guestPhone = phone()
    guestPhone.board.startNew()
    const squares = guestPhone.board.squares

    await joinLinkedGame({ ...guestPhone, joinCode: host.joinCode, name: 'Bea' })

    expect(createBoard({ storage: guestPhone.storage, random: fixedRandom(0.9) }).squares).toEqual(squares)
  })
})

describe('Starting a Game', () => {
  function gameOn(storage: InMemoryStorage) {
    return createGame({
      includedDecks: singleIncludedDeck(''),
      transport: new FakeTransport(),
      storage,
      random: fixedRandom(0),
      clock: new FakeClock(),
    })
  }

  it('never connects to the store when the Game is not linked', async () => {
    const database = new InMemoryLinkedGameDatabase()
    const game = gameOn(new InMemoryStorage())

    const host = await hostIfLinked({ game, connect: () => database.connect(), random: fixedRandom(0) })

    expect(host).toBeUndefined()
    expect(database.connectionCount).toBe(0)
  })

  it('hosts a Linked Game when "Conectada" is chosen', async () => {
    const database = new InMemoryLinkedGameDatabase()
    const game = gameOn(new InMemoryStorage())
    game.setLinked(true)

    const host = await hostIfLinked({ game, connect: () => database.connect(), random: fixedRandom(0) })

    expect(host?.joinCode).toBe('AAAA')
    expect(database.connectionCount).toBe(1)
  })
})

describe('Join URL', () => {
  it('carries the Join code as a parameter of the app URL', () => {
    expect(joinUrl('https://example.com/tune-timeline/', 'NQRT')).toBe('https://example.com/tune-timeline/?unirse=NQRT')
  })

  it('fills in the Join code when the app is opened from it', () => {
    expect(joinCodeFromUrl('https://example.com/tune-timeline/?unirse=NQRT')).toBe('NQRT')
    expect(joinCodeFromUrl('https://example.com/tune-timeline/')).toBeUndefined()
  })
})

describe('Announcing a Bingo', () => {
  const TOP_ROW = [0, 1, 2, 3, 4]

  function markWithAcceptedGuess(board: ReturnType<typeof createBoard>, index: number) {
    board.writeGuess(`Guess ${index}`)
    board.handInGuess()
    board.acceptGuess()
    board.mark(index)
  }

  async function table() {
    const { phone } = phones()
    let time = 0
    const now = () => ++time
    const hostPhone = phone()
    hostPhone.board.startNew()
    const host = await hostLinkedGame({ store: hostPhone.store, random: fixedRandom(0) })
    await host.setName('Ana')
    host.callBingos(hostPhone.board, now)
    const guestPhones = ['Bea', 'Carlos'].map(() => phone())
    const guests: LinkedGuest[] = []
    for (const [index, name] of ['Bea', 'Carlos'].entries()) {
      guestPhones[index].board.startNew()
      const guest = joinedGuest(await joinLinkedGame({ ...guestPhones[index], joinCode: host.joinCode, name }))
      guest.callBingos(guestPhones[index].board, now)
      guests.push(guest)
    }
    const announced = new Map<string, string | undefined>()
    host.subscribeBingo((caller) => announced.set('Ana', caller))
    guests.forEach((guest, index) => guest.subscribeBingo((caller) => announced.set(['Bea', 'Carlos'][index], caller)))
    return { boards: { Ana: hostPhone.board, Bea: guestPhones[0].board, Carlos: guestPhones[1].board }, announced }
  }

  async function settled() {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  it('announces a player\'s Bingo on every phone with their name', async () => {
    const { boards, announced } = await table()

    TOP_ROW.forEach((index) => markWithAcceptedGuess(boards.Bea, index))
    await settled()

    expect(Object.fromEntries(announced)).toEqual({ Ana: 'Bea', Bea: 'Bea', Carlos: 'Bea' })
  })

  it('announces nothing before any Bingo', async () => {
    const { boards, announced } = await table()

    TOP_ROW.slice(1).forEach((index) => markWithAcceptedGuess(boards.Bea, index))
    await settled()

    expect(Object.fromEntries(announced)).toEqual({ Ana: undefined, Bea: undefined, Carlos: undefined })
  })
  it('shows the first Bingo called when several players call one', async () => {
    const { boards, announced } = await table()

    TOP_ROW.forEach((index) => markWithAcceptedGuess(boards.Carlos, index))
    await settled()
    TOP_ROW.forEach((index) => markWithAcceptedGuess(boards.Ana, index))
    await settled()

    expect(Object.fromEntries(announced)).toEqual({ Ana: 'Carlos', Bea: 'Carlos', Carlos: 'Carlos' })
  })

  it('keeps the original call when the same player completes another line', async () => {
    const { boards, announced } = await table()

    TOP_ROW.forEach((index) => markWithAcceptedGuess(boards.Bea, index))
    await settled()
    TOP_ROW.forEach((index) => markWithAcceptedGuess(boards.Carlos, index))
    await settled()
    ;[5, 10, 15, 20].forEach((index) => markWithAcceptedGuess(boards.Bea, index))
    await settled()

    expect(announced.get('Ana')).toBe('Bea')
  })

  it('withdraws a call when removing a Mark undoes the Bingo', async () => {
    const { boards, announced } = await table()
    TOP_ROW.forEach((index) => markWithAcceptedGuess(boards.Bea, index))
    await settled()
    TOP_ROW.forEach((index) => markWithAcceptedGuess(boards.Carlos, index))
    await settled()

    boards.Bea.unmark(2)
    await settled()

    expect(Object.fromEntries(announced)).toEqual({ Ana: 'Carlos', Bea: 'Carlos', Carlos: 'Carlos' })
  })

  it('does not call a Bingo the Board already had before joining', async () => {
    const { phone } = phones()
    const host = await hostLinkedGame({ store: phone().store, random: fixedRandom(0) })
    const guestPhone = phone()
    guestPhone.board.startNew()
    TOP_ROW.forEach((index) => markWithAcceptedGuess(guestPhone.board, index))
    const guest = joinedGuest(await joinLinkedGame({ ...guestPhone, joinCode: host.joinCode, name: 'Bea' }))
    let announced: string | undefined
    host.subscribeBingo((caller) => (announced = caller))

    guest.callBingos(guestPhone.board, () => 1)
    await settled()

    expect(announced).toBeUndefined()
  })
  it('withdraws a call when the player stops following the Linked Game', async () => {
    const { phone } = phones()
    const host = await hostLinkedGame({ store: phone().store, random: fixedRandom(0) })
    const guestPhone = phone()
    guestPhone.board.startNew()
    const guest = joinedGuest(await joinLinkedGame({ ...guestPhone, joinCode: host.joinCode, name: 'Bea' }))
    let announced: string | undefined
    host.subscribeBingo((caller) => (announced = caller))
    const stopCalling = guest.callBingos(guestPhone.board, () => 1)
    TOP_ROW.forEach((index) => markWithAcceptedGuess(guestPhone.board, index))
    await settled()

    stopCalling()
    await settled()

    expect(announced).toBeUndefined()
  })
})
