import { describe, expect, it } from 'vitest'
import { createBoard, type Board } from '../board/board'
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
    guest.followTurnMarking(board)
    guest.shareGuess(board)
    let view: PlayerGuess[] = []
    guest.subscribeGuesses((guesses) => (view = guesses))
    guests.push({ guest, board, view: () => view })
  }
  const playSnippet = async () => {
    const turnStarted = game.nextSong()
    await clock.run(6000)
    await turnStarted
  }
  return {
    game,
    host,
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
    })
  })
})
