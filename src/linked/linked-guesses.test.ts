import { describe, expect, it } from 'vitest'
import { createBoard, type Board, type TurnMarking } from '../board/board'
import { categoryColour, type CategoryColour } from '../game/categories'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck, pressNextSong } from '../game/fakes'
import itunesLayla from '../game/fixtures/itunes-search-eric-clapton-layla.json'
import itunesBohemianRhapsody from '../game/fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { createGame } from '../game/game'
import { InMemoryLinkedGameDatabase } from './in-memory-linked-game-store'
import { hostLinkedGame, joinLinkedGame, type LinkedGuest, type PlayerGuess } from './linked-game'

const BOHEMIAN_RHAPSODY_SEARCH =
  'https://itunes.apple.com/search?term=Queen+Bohemian+Rhapsody&country=ES&entity=song&limit=10'

const LAYLA_SEARCH = 'https://itunes.apple.com/search?term=Eric+Clapton+Layla&country=ES&entity=song&limit=10'

const QUEEN_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen
song,https://open.spotify.com/track/0aaaaaaaaaaaaaaaaaaaaa,Layla,1970,Eric Clapton`

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function newBoard(): Board {
  const board = createBoard({
    storage: new InMemoryStorage(),
    random: fixedRandom(0.3),
  })
  board.startNew()
  return board
}

async function linkedTable(guestNames: string[]) {
  const database = new InMemoryLinkedGameDatabase()
  const transport = new FakeTransport()
  transport.respond(BOHEMIAN_RHAPSODY_SEARCH, itunesBohemianRhapsody)
  transport.respond(LAYLA_SEARCH, itunesLayla)
  const clock = new FakeClock()
  const game = createGame({
    includedDecks: singleIncludedDeck(QUEEN_DECK_CSV),
    transport,
    storage: new InMemoryStorage(),
    random: fixedRandom(0),
    clock,
  })
  const host = await hostLinkedGame({ store: database.connect(), random: fixedRandom(0), now: () => 0 })
  await host.setName('Ana')
  host.mirror(game)
  const hostBoard = newBoard()
  host.shareGuess(hostBoard)
  let hostView: PlayerGuess[] = []
  host.subscribeGuesses((guesses) => (hostView = guesses))
  const guests: {
    guest: LinkedGuest
    board: Board
    view: () => PlayerGuess[]
    marking: () => TurnMarking | undefined
  }[] = []
  for (const name of guestNames) {
    const board = newBoard()
    const result = await joinLinkedGame({
      store: database.connect(),
      board,
      joinCode: host.joinCode,
      name,
    })
    if (result.outcome !== 'joined') throw new Error(`Expected to join, got ${result.outcome}`)
    const guest = result.guest
    guest.shareGuess(board)
    let marking: TurnMarking | undefined
    guest.followTurnMarking(board, (current) => (marking = current))
    let view: PlayerGuess[] = []
    guest.subscribeGuesses((guesses) => (view = guesses))
    guests.push({ guest, board, view: () => view, marking: () => marking })
  }
  const playSnippet = async () => {
    const turnStarted = pressNextSong(game)
    await clock.run(6000)
    await turnStarted
  }
  const turnColour = (): CategoryColour => {
    const turn = game.turn
    if (!('category' in turn)) throw new Error(`No Category in phase ${turn.phase}`)
    return categoryColour(turn.category.id)
  }
  return {
    game,
    host,
    turnColour,
    hostBoard,
    hostView: () => hostView,
    guests,
    playSnippet,
  }
}

describe('Guesses in a Linked Game', () => {
  it('shows every phone who has handed in a Guess before the Reveal, without its text', async () => {
    const { guests, hostView, playSnippet } = await linkedTable(['Bea', 'Carlos'])
    await playSnippet()

    guests[0].board.writeGuess('Antes')
    guests[0].board.handInGuess()

    const handedIn = [
      { name: 'Ana', host: true, handedIn: false },
      { name: 'Bea', host: false, handedIn: true },
      { name: 'Carlos', host: false, handedIn: false },
    ]
    expect(hostView()).toEqual(handedIn)
    expect(guests[1].view()).toEqual(handedIn)
  })

  it("shows every phone every player's Guess after the Reveal, and no Guess for a player who handed in nothing", async () => {
    const { game, guests, hostBoard, hostView, playSnippet } = await linkedTable(['Bea', 'Carlos'])
    await playSnippet()
    hostBoard.writeGuess('Después')
    hostBoard.handInGuess()
    guests[0].board.writeGuess('Antes')
    guests[0].board.handInGuess()

    game.reveal()

    const revealed = [
      { name: 'Ana', host: true, handedIn: true, text: 'Después' },
      { name: 'Bea', host: false, handedIn: true, text: 'Antes' },
      { name: 'Carlos', host: false, handedIn: false },
    ]
    expect(hostView()).toEqual(revealed)
    expect(guests[0].view()).toEqual(revealed)
    expect(guests[1].view()).toEqual(revealed)
  })

  it('keeps a handed-in Guest Guess unchangeable', async () => {
    const { game, guests, hostView, playSnippet } = await linkedTable(['Bea'])
    await playSnippet()
    guests[0].board.writeGuess('Antes')
    guests[0].board.handInGuess()

    guests[0].board.writeGuess('Después')
    game.reveal()

    expect(hostView()[1]).toEqual({
      name: 'Bea',
      host: false,
      handedIn: true,
      text: 'Antes',
    })
  })

  it('hands in the Guest draft when the Host reveals the Card', async () => {
    const { game, guests, hostView, playSnippet } = await linkedTable(['Bea'])
    await playSnippet()
    guests[0].board.writeGuess('Antes')

    game.reveal()

    expect(hostView()[1]).toEqual({
      name: 'Bea',
      host: false,
      handedIn: true,
      text: 'Antes',
    })
  })

  it('resets every Guess for the next Turn', async () => {
    const { game, guests, hostView, playSnippet } = await linkedTable(['Bea'])
    await playSnippet()
    guests[0].board.writeGuess('Antes')
    guests[0].board.handInGuess()
    game.reveal()

    void pressNextSong(game)
    await settle()

    expect(hostView()[1]).toEqual({
      name: 'Bea',
      host: false,
      handedIn: false,
    })
    expect(guests[0].board.guess).toEqual({ status: 'draft', text: '' })
  })
})

function squaresOf(board: Board, matches: (colour: CategoryColour) => boolean): number[] {
  return board.squares.flatMap((square, index) => (matches(square.colour) ? [index] : []))
}

describe('Ticks in a Linked Game', () => {
  it('shows every phone a tick once a player marks for the Turn', async () => {
    const { game, guests, hostView, playSnippet, turnColour } = await linkedTable(['Bea', 'Carlos'])
    await playSnippet()
    guests[0].board.writeGuess('Antes')
    guests[0].board.handInGuess()
    game.reveal()

    guests[0].marking()?.mark(squaresOf(guests[0].board, (colour) => colour === turnColour())[0])

    const marked = { name: 'Bea', host: false, handedIn: true, text: 'Antes', marked: true }
    expect(hostView()[1]).toEqual(marked)
    expect(guests[1].view()[1]).toEqual(marked)
  })

  it('removes the tick when the player undoes their Mark', async () => {
    const { game, guests, hostView, playSnippet, turnColour } = await linkedTable(['Bea'])
    await playSnippet()
    guests[0].board.writeGuess('Antes')
    game.reveal()
    guests[0].marking()?.mark(squaresOf(guests[0].board, (colour) => colour === turnColour())[0])

    guests[0].marking()?.undo()

    expect(hostView()[1]).toEqual({ name: 'Bea', host: false, handedIn: true, text: 'Antes' })
  })

  it('never shows a cross for a player who does not mark', async () => {
    const { game, guests, hostBoard, hostView, playSnippet } = await linkedTable(['Bea'])
    await playSnippet()
    hostBoard.writeGuess('Después')
    hostBoard.handInGuess()
    game.reveal()
    const hostMarking = hostBoard.openTurnMarking('pink')

    hostMarking.close()

    expect(hostView()[0]).toEqual({ name: 'Ana', host: true, handedIn: true, text: 'Después' })
    expect(guests[0].view()[0]).toEqual({ name: 'Ana', host: true, handedIn: true, text: 'Después' })
  })

  it('shows a tick for the Host once they mark, also after they share their Guess again', async () => {
    const { game, guests, host, hostBoard, hostView, playSnippet, turnColour } = await linkedTable(['Bea'])
    await playSnippet()
    hostBoard.writeGuess('Después')
    game.reveal()
    const hostMarking = hostBoard.openTurnMarking(turnColour())
    hostMarking.mark(squaresOf(hostBoard, (colour) => colour === turnColour())[0])

    host.shareGuess(hostBoard)

    const marked = { name: 'Ana', host: true, handedIn: true, text: 'Después', marked: true }
    expect(hostView()[0]).toEqual(marked)
    expect(guests[0].view()[0]).toEqual(marked)
  })

  it('shows no tick before the player marks', async () => {
    const { game, guests, playSnippet } = await linkedTable(['Bea'])
    await playSnippet()
    guests[0].board.writeGuess('Antes')
    game.reveal()

    expect(guests[0].view()[1]).toEqual({ name: 'Bea', host: false, handedIn: true, text: 'Antes' })
  })
})

describe('Guest marking in a Linked Game', () => {
  it('lets a Guest with a handed-in Guess mark one square of the Turn\'s Category colour after the Reveal', async () => {
    const { game, guests, playSnippet, turnColour } = await linkedTable(['Bea'])
    await playSnippet()
    const { board, marking } = guests[0]
    board.writeGuess('Antes')
    game.reveal()
    const [other] = squaresOf(board, (colour) => colour !== turnColour())
    const [first, second] = squaresOf(board, (colour) => colour === turnColour())

    expect(marking()?.mark(other)).toBe(false)
    expect(marking()?.mark(first)).toBe(true)
    expect(marking()?.mark(second)).toBe(false)
    expect(board.squares.filter((square) => square.marked)).toEqual([
      { colour: turnColour(), marked: true, guess: 'Antes' },
    ])
  })

  it('gives a Guest no Turn marking before the Reveal', async () => {
    const { guests, playSnippet } = await linkedTable(['Bea'])
    await playSnippet()
    guests[0].board.writeGuess('Antes')
    guests[0].board.handInGuess()

    expect(guests[0].marking()).toBeUndefined()
  })

  it('keeps a Guest without a handed-in Guess from marking in that Turn', async () => {
    const { game, guests, playSnippet, turnColour } = await linkedTable(['Bea'])
    await playSnippet()
    game.reveal()
    const [square] = squaresOf(guests[0].board, (colour) => colour === turnColour())

    expect(guests[0].marking()?.mark(square)).toBe(false)
    expect(guests[0].board.squares.some((current) => current.marked)).toBe(false)
  })

})

describe('Marking until the next Reveal in a Linked Game', () => {
  async function nextTurnAfterGuessing(guestNames: string[], guess: string) {
    const table = await linkedTable(guestNames)
    await table.playSnippet()
    table.guests[0].board.writeGuess(guess)
    table.hostBoard.writeGuess(guess)
    table.game.reveal()
    table.hostBoard.openTurnMarking(table.turnColour())
    const previousColour = table.turnColour()
    await table.playSnippet()
    table.hostBoard.startTurn()
    return { ...table, previousColour }
  }

  it("lets a Guest mark the previous Turn's colour while the next Turn plays", async () => {
    const { guests, previousColour } = await nextTurnAfterGuessing(['Bea'], 'Antes')
    const [square] = squaresOf(guests[0].board, (colour) => colour === previousColour)

    expect(guests[0].marking()?.fromPreviousTurn).toBe(true)
    expect(guests[0].marking()?.mark(square)).toBe(true)
    expect(guests[0].board.squares[square]).toEqual({ colour: previousColour, marked: true, guess: 'Antes' })
  })

  it("lets the Host mark the previous Turn's colour while the next Turn plays", async () => {
    const { hostBoard, previousColour } = await nextTurnAfterGuessing(['Bea'], 'Antes')
    const [square] = squaresOf(hostBoard, (colour) => colour === previousColour)

    expect(hostBoard.turnMarking?.mark(square)).toBe(true)
  })

  it("keeps the next Turn's Guess and the previous Turn's pending Mark apart for a Guest", async () => {
    const { guests, hostView, previousColour } = await nextTurnAfterGuessing(['Bea'], 'Antes')
    const { board } = guests[0]

    board.writeGuess('Después')
    board.handInGuess()
    guests[0].marking()?.mark(squaresOf(board, (colour) => colour === previousColour)[0])

    expect(board.guess).toEqual({ status: 'handedIn', text: 'Después' })
    expect(board.squares.filter((square) => square.marked)).toEqual([
      { colour: previousColour, marked: true, guess: 'Antes' },
    ])
    expect(hostView()[1]).toEqual({ name: 'Bea', host: false, handedIn: true })
  })

  it('attributes no tick to the next Turn for a late Mark', async () => {
    const { game, guests, hostView, previousColour } = await nextTurnAfterGuessing(['Bea', 'Carlos'], 'Antes')
    expect(guests[0].marking()?.mark(squaresOf(guests[0].board, (colour) => colour === previousColour)[0])).toBe(true)

    game.reveal()

    expect(hostView()[1]).toEqual({ name: 'Bea', host: false, handedIn: false })
    expect(guests[1].view()[1]).toEqual({ name: 'Bea', host: false, handedIn: false })
  })

  it("ends a Guest's previous Turn marking at the next Reveal", async () => {
    const { game, guests, previousColour } = await nextTurnAfterGuessing(['Bea'], 'Antes')
    const previous = guests[0].marking()
    guests[0].board.writeGuess('Después')

    game.reveal()

    expect(previous?.mark(squaresOf(guests[0].board, (colour) => colour === previousColour)[0])).toBe(false)
    expect(guests[0].marking()?.fromPreviousTurn).toBe(false)
    expect(guests[0].marking()?.awaitingGuess).toBe('Después')
  })
})
