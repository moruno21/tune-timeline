import { describe, expect, it } from 'vitest'
import { createBoard } from '../board/board'
import { CATEGORIES_BY_DIFFICULTY, categoryColour } from '../game/categories'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck } from '../game/fakes'
import itunesBohemianRhapsody from '../game/fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { InMemoryLinkedGameDatabase } from '../linked/in-memory-linked-game-store'
import { joinLinkedGame, type JoinResult, type LinkedGuest } from '../linked/linked-game'
import type { LinkedGameStore } from '../linked/linked-game-store'
import { resumeLinkedGame } from '../linked/linked-resume'
import { createPhone, type Phone, type PhoneState } from './phone'

const BOHEMIAN_RHAPSODY_SEARCH =
  'https://itunes.apple.com/search?term=Queen+Bohemian+Rhapsody&country=ES&entity=song&limit=10'
const BOHEMIAN_RHAPSODY_SNIPPET =
  'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/44/10/de/4410de9b-4b10-c763-baf8-c4911c032248/mzaf_3700911105004619705.plus.aac.p.m4a'

const QUEEN_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen
song,https://open.spotify.com/track/5ChkMS8OtdzJeqyybCc9R5,Billie Jean,1982,Michael Jackson`

const BOHEMIAN_RHAPSODY_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen`

const BEFORE_2000 = { id: 'before-2000', label: '¿Antes del 2000?' } as const
const BEGINNERS = CATEGORIES_BY_DIFFICULTY.beginners
const BOHEMIAN_RHAPSODY_CARD = { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' }

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function setup({
  deckCsv = QUEEN_DECK_CSV,
  transport = queenTransport(),
  connect = (): Promise<LinkedGameStore> => new Promise(() => {}),
} = {}) {
  const clock = new FakeClock()
  const storage = new InMemoryStorage()
  const phone = createPhone({
    includedDecks: singleIncludedDeck(deckCsv),
    transport,
    storage,
    random: fixedRandom(0),
    clock,
    connect,
    now: () => 0,
  })
  return { phone, clock, storage }
}

async function hosting(options: { deckCsv?: string } = {}) {
  const database = new InMemoryLinkedGameDatabase()
  const connect = async () => database.connect('host-uid')
  const hosted = setup({ ...options, connect })
  hosted.phone.preferences.setLinked(true)
  await hosted.phone.start()
  const joinCode = hosted.phone.state.kind === 'lobby' ? hosted.phone.state.joinCode : ''
  return { ...hosted, database, connect, joinCode }
}

async function joinAsGuest(database: InMemoryLinkedGameDatabase, joinCode: string, name: string) {
  const board = createBoard({ storage: new InMemoryStorage(), random: fixedRandom(0.3) })
  board.startNew()
  const result: JoinResult = await joinLinkedGame({ store: database.connect(`${name}-uid`), board, joinCode, name })
  if (result.outcome !== 'joined') throw new Error(`Expected to join, got ${result.outcome}`)
  result.guest.shareGuess(board)
  return { guest: result.guest, board }
}

function endedFor(guest: LinkedGuest) {
  let ended = false
  guest.onEnded(() => (ended = true))
  return () => ended
}

function queenTransport() {
  const transport = new FakeTransport()
  transport.respond(BOHEMIAN_RHAPSODY_SEARCH, itunesBohemianRhapsody)
  return transport
}

async function playUntilSnippet(phone: Phone, clock: FakeClock) {
  await phone.start()
  await clock.run(6000)
}

async function playUntilCard(phone: Phone, clock: FakeClock) {
  await playUntilSnippet(phone, clock)
  phone.reveal()
}

function turnOf(phone: Phone) {
  if (phone.state.kind !== 'playing') throw new Error(`The Phone is ${phone.state.kind}, not playing`)
  return phone.state.turn
}

function turnMarkingOf(phone: Phone) {
  if (phone.state.kind !== 'playing') throw new Error(`The Phone is ${phone.state.kind}, not playing`)
  return phone.state.turnMarking
}

describe('Phone', () => {
  it('is at home until a Game starts', () => {
    const { phone } = setup()

    expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
  })

  it('plays alone in a Game that is not linked, spinning the Roulette over the Difficulty Categories', async () => {
    const { phone } = setup()

    await phone.start()

    expect(phone.state).toEqual<PhoneState>({
      kind: 'playing',
      role: 'alone',
      turn: { stage: 'roulette', categories: BEGINNERS, category: BEFORE_2000 },
      turnMarking: undefined,
    })
  })

  it('counts down and then drives the Snippet of the Turn', async () => {
    const { phone, clock } = setup()
    await phone.start()
    await settle()
    clock.advance(3000)
    await settle()
    const countdown = turnOf(phone)

    await clock.run(3000)

    expect(countdown).toEqual({ stage: 'countdown', categories: BEGINNERS, category: BEFORE_2000 })
    expect(turnOf(phone)).toEqual({
      stage: 'snippet',
      categories: BEGINNERS,
      category: BEFORE_2000,
      snippet: { url: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'running', take: 1 },
    })
  })

  it('pauses, resumes, replays and ends the Snippet', async () => {
    const { phone, clock } = setup()
    await playUntilSnippet(phone, clock)
    const playbacks = []

    phone.pause()
    playbacks.push(turnOf(phone))
    phone.resume()
    playbacks.push(turnOf(phone))
    phone.replay()
    playbacks.push(turnOf(phone))
    phone.snippetEnded()
    playbacks.push(turnOf(phone))

    expect(playbacks.map((turn) => (turn.stage === 'snippet' ? turn.snippet : undefined))).toEqual([
      { url: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'paused', take: 1 },
      { url: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'running', take: 1 },
      { url: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'running', take: 2 },
      { url: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'ended', take: 2 },
    ])
  })

  it('shows the Card on the Reveal', async () => {
    const { phone, clock } = setup()

    await playUntilCard(phone, clock)

    expect(turnOf(phone)).toEqual({
      stage: 'card',
      categories: BEGINNERS,
      category: BEFORE_2000,
      card: BOHEMIAN_RHAPSODY_CARD,
    })
  })

  it('reaches the offline stage when the Snippet cannot be found', async () => {
    const { phone, clock } = setup({ transport: new FakeTransport() })

    await playUntilSnippet(phone, clock)

    expect(turnOf(phone)).toEqual({ stage: 'offline' })
  })

  it('reaches the exhausted stage and keeps playing the same Game after a reshuffle', async () => {
    const { phone, clock } = setup({ deckCsv: BOHEMIAN_RHAPSODY_DECK_CSV })
    await playUntilCard(phone, clock)
    await phone.nextSong()
    const exhausted = turnOf(phone)

    void phone.reshuffle()

    expect(exhausted).toEqual({ stage: 'exhausted' })
    expect(phone.state).toMatchObject({ kind: 'playing', role: 'alone', turn: { stage: 'roulette' } })
  })

  it('stays at home when the Draw pile allows no Song', async () => {
    const { phone } = setup({ deckCsv: 'type,url,top,center,bottom' })

    await phone.start()

    expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
  })

  describe('starting', () => {
    it('ignores a start while a previous start is still in progress', async () => {
      let connections = 0
      const { phone } = setup({
        connect: () => {
          connections++
          return new Promise(() => {})
        },
      })
      phone.preferences.setLinked(true)

      void phone.start()
      void phone.start()
      await settle()

      expect(connections).toBe(1)
      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: true, hostingFailed: false })
    })

    it('ignores a start while a Game is being played', async () => {
      const { phone, clock } = setup()
      await playUntilSnippet(phone, clock)

      await phone.start()

      expect(turnOf(phone).stage).toBe('snippet')
    })

    it('returns home showing that hosting failed when the Linked Game cannot be reached', async () => {
      const { phone } = setup({ connect: () => Promise.reject(new Error('offline')) })
      phone.preferences.setLinked(true)

      await phone.start()

      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: true })
    })

    it('retries hosting after hosting failed', async () => {
      const database = new InMemoryLinkedGameDatabase()
      let attempts = 0
      const { phone } = setup({
        connect: async () => {
          attempts++
          if (attempts === 1) throw new Error('offline')
          return database.connect('host-uid')
        },
      })
      phone.preferences.setLinked(true)
      await phone.start()

      await phone.start()

      expect(phone.state).toMatchObject({ kind: 'lobby', joinCode: expect.stringMatching(/^[A-Z]{4}$/) })
    })
  })

  describe('hosting a Linked Game', () => {
    it('opens the lobby with a Join code and the Game settings', async () => {
      const { phone, joinCode } = await hosting()

      expect(joinCode).toMatch(/^[A-Z]{4}$/)
      expect(phone.state).toMatchObject({
        kind: 'lobby',
        joinCode,
        players: [],
        settings: { linked: true, difficulty: 'beginners' },
        connected: true,
      })
    })

    it('shows the Guests who join the lobby', async () => {
      const { phone, database, joinCode } = await hosting()

      await joinAsGuest(database, joinCode, 'Bea')

      expect(phone.state).toMatchObject({ kind: 'lobby', players: [{ name: 'Bea', host: false }] })
    })

    it('lists the Host under its name in the lobby', async () => {
      const { phone } = await hosting()

      phone.nameHost('Ana')
      await settle()

      expect(phone.state).toMatchObject({ kind: 'lobby', players: [{ name: 'Ana', host: true }] })
    })

    it('plays as Host once the hosted Game starts, under the Host name', async () => {
      const { phone, database, joinCode } = await hosting()
      await joinAsGuest(database, joinCode, 'Bea')

      phone.startHostedGame('Ana')

      expect(phone.state).toEqual<PhoneState>({
        kind: 'playing',
        role: 'host',
        joinCode,
        turn: { stage: 'roulette', categories: BEGINNERS, category: BEFORE_2000 },
        players: [
          { name: 'Ana', host: true },
          { name: 'Bea', host: false },
        ],
        guesses: [
          { name: 'Ana', host: true, handedIn: false },
          { name: 'Bea', host: false, handedIn: false },
        ],
        bingoCaller: undefined,
        connected: true,
        turnMarking: undefined,
      })
    })

    it('mirrors its Game to the Guests', async () => {
      const { phone, clock, database, joinCode } = await hosting()
      const { guest } = await joinAsGuest(database, joinCode, 'Bea')
      const phases: string[] = []
      guest.subscribeTurn((turn) => {
        if (phases.at(-1) !== turn.phase) phases.push(turn.phase)
      })

      phone.startHostedGame('Ana')
      await clock.run(6000)
      phone.reveal()

      expect(phases).toEqual(['waiting', 'roulette', 'snippet', 'reveal'])
    })

    it('drives the Snippet from its own Game', async () => {
      const { phone, clock } = await hosting()

      phone.startHostedGame('Ana')
      await clock.run(6000)

      expect(turnOf(phone)).toMatchObject({
        stage: 'snippet',
        snippet: { url: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'running', take: 1 },
      })
    })

    it('shows the Guesses handed in by its Guests', async () => {
      const { phone, database, joinCode } = await hosting()
      const { board } = await joinAsGuest(database, joinCode, 'Bea')
      phone.startHostedGame('Ana')

      board.writeGuess('Queen')
      board.handInGuess()

      expect(phone.state).toMatchObject({ guesses: [{ name: 'Ana' }, { name: 'Bea', handedIn: true }] })
    })

    it('shows the Guest who calls Bingo', async () => {
      const { phone, database, joinCode } = await hosting()
      const { guest } = await joinAsGuest(database, joinCode, 'Bea')
      phone.startHostedGame('Ana')

      await database.connect('Bea-uid').writeServerTime(`games/${guest.joinCode}/players/Bea-uid/bingoCalledAt`)

      expect(phone.state).toMatchObject({ kind: 'playing', bingoCaller: 'Bea' })
    })

    it('shows when it loses the connection to the Linked Game', async () => {
      const { phone, database } = await hosting()
      phone.startHostedGame('Ana')

      database.setOnline('host-uid', false)

      expect(phone.state).toMatchObject({ kind: 'playing', role: 'host', connected: false })
    })

    it('opens the Turn marking on the Card when a Board exists', async () => {
      const { phone, clock } = await hosting()
      phone.board.startNew()
      phone.startHostedGame('Ana')
      await clock.run(6000)

      phone.reveal()

      expect(phone.board.turnMarking?.colour).toBe(categoryColour(BEFORE_2000.id))
      expect(turnMarkingOf(phone)).toMatchObject({ fromPreviousTurn: false })
    })

    it('stays at home and ends the Linked Game when the Draw pile allows no Song', async () => {
      const { phone, storage, connect } = await hosting({ deckCsv: 'type,url,top,center,bottom' })
      await settle()

      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
      expect(await resumeLinkedGame({ storage, connect })).toBeUndefined()
    })

    it('remembers the Linked Game it hosts', async () => {
      const { storage, connect, joinCode } = await hosting()

      const resumed = await resumeLinkedGame({ storage, connect })

      expect(resumed).toMatchObject({ role: 'host', session: { joinCode } })
    })

    describe('leaving', () => {
      it('ends the Linked Game for its Guests, forgets it and closes the Turn marking', async () => {
        const { phone, clock, storage, connect, database, joinCode } = await hosting()
        const { guest } = await joinAsGuest(database, joinCode, 'Bea')
        const guestSawEnd = endedFor(guest)
        phone.board.startNew()
        phone.startHostedGame('Ana')
        await clock.run(6000)
        phone.reveal()

        phone.leave()
        await settle()

        expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
        expect(guestSawEnd()).toBe(true)
        expect(await resumeLinkedGame({ storage, connect })).toBeUndefined()
        expect(phone.board.turnMarking).toBeUndefined()
      })

      it('ends the Linked Game from the lobby', async () => {
        const { phone, database, joinCode } = await hosting()
        const { guest } = await joinAsGuest(database, joinCode, 'Bea')
        const guestSawEnd = endedFor(guest)

        phone.leave()
        await settle()

        expect(phone.state.kind).toBe('home')
        expect(guestSawEnd()).toBe(true)
      })

      it('stops mirroring the Game it left', async () => {
        const { phone, clock, database, joinCode } = await hosting()
        phone.startHostedGame('Ana')
        phone.leave()
        await settle()

        await clock.run(6000)

        expect(await database.connect('observer').read(`games/${joinCode}`)).toBeNull()
      })
    })
  })

  describe('leaving', () => {
    it('returns home', async () => {
      const { phone, clock } = setup()
      await playUntilSnippet(phone, clock)

      phone.leave()

      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
    })

    it('puts a Song left mid-Turn back in the Draw pile', async () => {
      const { phone, clock } = setup()
      await playUntilSnippet(phone, clock)
      phone.leave()

      await playUntilSnippet(phone, clock)
      phone.reveal()

      expect(turnOf(phone)).toMatchObject({ stage: 'card', card: BOHEMIAN_RHAPSODY_CARD })
    })

    it('never moves on with the Turn it left', async () => {
      const { phone, clock } = setup()
      await phone.start()
      phone.leave()

      await clock.run(6000)

      expect(phone.state.kind).toBe('home')
    })

    it('closes the Turn marking', async () => {
      const { phone, clock } = setup()
      phone.board.startNew()
      await playUntilCard(phone, clock)

      phone.leave()

      expect(phone.board.turnMarking).toBeUndefined()
    })
  })

  describe('Turn marking', () => {
    it('opens on the Card in the Category colour when a Board exists', async () => {
      const { phone, clock } = setup()
      phone.board.startNew()

      await playUntilCard(phone, clock)

      expect(phone.board.turnMarking?.colour).toBe(categoryColour(BEFORE_2000.id))
      expect(turnMarkingOf(phone)).toMatchObject({ fromPreviousTurn: false, awaitingGuess: false })
    })

    it('does not open on the Card when no Board exists', async () => {
      const { phone, clock } = setup()

      await playUntilCard(phone, clock)

      expect(phone.board.turnMarking).toBeUndefined()
      expect(turnMarkingOf(phone)).toBeUndefined()
    })

    it('lets the player Mark a square for the Guess handed in this Turn', async () => {
      const { phone, clock } = setup()
      phone.board.startNew()
      phone.board.writeGuess('Queen')
      phone.board.handInGuess()
      await playUntilCard(phone, clock)
      const [index] = turnMarkingOf(phone)?.markable ?? []

      phone.board.turnMarking?.mark(index)

      expect(turnMarkingOf(phone)).toMatchObject({ awaitingGuess: false, markable: [], markedIndex: index })
    })

    it('moves to the previous Turn when the next Turn starts', async () => {
      const { phone, clock } = setup()
      phone.board.startNew()
      phone.board.writeGuess('Queen')
      phone.board.handInGuess()
      await playUntilCard(phone, clock)

      void phone.nextSong()

      expect(phone.board.turnMarking?.fromPreviousTurn).toBe(true)
      expect(turnMarkingOf(phone)).toMatchObject({ fromPreviousTurn: true })
    })
  })
})
