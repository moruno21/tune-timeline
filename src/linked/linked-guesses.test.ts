import { describe, expect, it } from 'vitest'
import { createBoard, type Board, type TurnMarking } from '../board/board'
import { categoryColour, type CategoryColour } from '../game/categories'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck } from '../game/fakes'
import itunesBohemianRhapsody from '../game/fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { createGame } from '../game/game'
import { InMemoryLinkedGameDatabase } from './in-memory-linked-game-store'
import { hostLinkedGame, joinLinkedGame, type LinkedGuest, type PlayerGuess } from './linked-game'

const BOHEMIAN_RHAPSODY_SEARCH =
  'https://itunes.apple.com/search?term=Queen+Bohemian+Rhapsody&country=ES&entity=song&limit=10'

const QUEEN_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen`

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
    const turnStarted = game.nextSong()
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

    void game.nextSong()
    await settle()

    expect(hostView()[1]).toEqual({
      name: 'Bea',
      host: false,
      handedIn: false,
    })
    expect(guests[0].board.guess).toEqual({ status: 'draft', text: '' })
  })

  it('keeps showing a Guest Guess after its player rejects it during the Reveal', async () => {
    const { game, guests, hostView, playSnippet } = await linkedTable(['Bea'])
    await playSnippet()
    guests[0].board.writeGuess('Antes')
    guests[0].board.handInGuess()
    game.reveal()

    guests[0].board.rejectGuess()

    expect(hostView()[1]).toEqual({
      name: 'Bea',
      host: false,
      handedIn: true,
      text: 'Antes',
      verdict: 'rejected',
    })
  })
})

function squaresOf(board: Board, matches: (colour: CategoryColour) => boolean): number[] {
  return board.squares.flatMap((square, index) => (matches(square.colour) ? [index] : []))
}

describe('Verdicts in a Linked Game', () => {
  it('shows every phone a ✓ when a player accepts their own Guess, also after they mark', async () => {
    const { game, guests, hostView, playSnippet, turnColour } = await linkedTable(['Bea', 'Carlos'])
    await playSnippet()
    guests[0].board.writeGuess('Antes')
    guests[0].board.handInGuess()
    game.reveal()

    guests[0].board.acceptGuess()
    guests[0].marking()?.mark(squaresOf(guests[0].board, (colour) => colour === turnColour())[0])

    const accepted = { name: 'Bea', host: false, handedIn: true, text: 'Antes', verdict: 'accepted' }
    expect(hostView()[1]).toEqual(accepted)
    expect(guests[1].view()[1]).toEqual(accepted)
  })

  it('shows every phone a ✗ when a player rejects their own Guess', async () => {
    const { game, guests, hostBoard, hostView, playSnippet } = await linkedTable(['Bea'])
    await playSnippet()
    hostBoard.writeGuess('Después')
    hostBoard.handInGuess()
    game.reveal()

    hostBoard.rejectGuess()

    const rejected = { name: 'Ana', host: true, handedIn: true, text: 'Después', verdict: 'rejected' }
    expect(hostView()[0]).toEqual(rejected)
    expect(guests[0].view()[0]).toEqual(rejected)
  })

  it('keeps showing a verdict after the player shares their Guess again during the Reveal', async () => {
    const { game, host, hostBoard, hostView, playSnippet, turnColour } = await linkedTable([])
    await playSnippet()
    hostBoard.writeGuess('Después')
    hostBoard.handInGuess()
    game.reveal()
    hostBoard.acceptGuess()
    hostBoard.mark(squaresOf(hostBoard, (colour) => colour === turnColour())[0])

    host.shareGuess(hostBoard)

    expect(hostView()[0]).toEqual({ name: 'Ana', host: true, handedIn: true, text: 'Después', verdict: 'accepted' })
  })

  it('shows no verdict while a Guess is not judged yet', async () => {
    const { game, guests, playSnippet } = await linkedTable(['Bea'])
    await playSnippet()
    guests[0].board.writeGuess('Antes')
    game.reveal()

    expect(guests[0].view()[1]).toEqual({ name: 'Bea', host: false, handedIn: true, text: 'Antes' })
  })
})

describe('Guest marking in a Linked Game', () => {
  it('lets a Guest with an accepted Guess mark one square of the Turn\'s Category colour after the Reveal', async () => {
    const { game, guests, playSnippet, turnColour } = await linkedTable(['Bea'])
    await playSnippet()
    const { board, marking } = guests[0]
    board.writeGuess('Antes')
    game.reveal()
    board.acceptGuess()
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

  it('keeps a Guest without a Guess or with a rejected Guess from marking in that Turn', async () => {
    const { game, guests, playSnippet, turnColour } = await linkedTable(['Bea', 'Carlos'])
    await playSnippet()
    guests[1].board.writeGuess('Antes')
    game.reveal()
    guests[1].board.rejectGuess()
    const square = (board: Board) => squaresOf(board, (colour) => colour === turnColour())[0]

    expect(guests[0].marking()?.mark(square(guests[0].board))).toBe(false)
    expect(guests[1].marking()?.mark(square(guests[1].board))).toBe(false)
    expect(guests[0].board.squares.some((current) => current.marked)).toBe(false)
    expect(guests[1].board.squares.some((current) => current.marked)).toBe(false)
  })

  it('closes the Guest Turn marking when the next Turn starts', async () => {
    const { game, guests, playSnippet } = await linkedTable(['Bea'])
    await playSnippet()
    game.reveal()

    void game.nextSong()
    await settle()

    expect(guests[0].marking()).toBeUndefined()
  })
})
