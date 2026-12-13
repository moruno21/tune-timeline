import { describe, expect, it } from 'vitest'
import { createBoard, type Board } from '../board/board'
import { CATEGORIES_BY_DIFFICULTY, categoryColour, type CategoryColour } from '../game/categories'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck } from '../game/fakes'
import itunesLayla from '../game/fixtures/itunes-search-eric-clapton-layla.json'
import itunesBohemianRhapsody from '../game/fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { InMemoryLinkedGameDatabase } from '../linked/in-memory-linked-game-store'
import { joinLinkedGame, type JoinResult, type LinkedGuest } from '../linked/linked-game'
import type { LinkedGameStore } from '../linked/linked-game-store'
import { rememberLinkedSession, resumeLinkedGame } from '../linked/linked-resume'
import { createPhone, type Phone, type PhoneState } from './phone'

const BOHEMIAN_RHAPSODY_SEARCH =
  'https://itunes.apple.com/search?term=Queen+Bohemian+Rhapsody&country=ES&entity=song&limit=10'
const BOHEMIAN_RHAPSODY_SNIPPET =
  'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/44/10/de/4410de9b-4b10-c763-baf8-c4911c032248/mzaf_3700911105004619705.plus.aac.p.m4a'

const LAYLA_SEARCH = 'https://itunes.apple.com/search?term=Eric+Clapton+Layla&country=ES&entity=song&limit=10'

const QUEEN_AND_LAYLA_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen
song,https://open.spotify.com/track/0aaaaaaaaaaaaaaaaaaaaa,Layla,1970,Eric Clapton`

const QUEEN_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen
song,https://open.spotify.com/track/5ChkMS8OtdzJeqyybCc9R5,Billie Jean,1982,Michael Jackson`

const BOHEMIAN_RHAPSODY_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen`

const BEFORE_2000 = { id: 'before-2000', label: '¿Antes del 2000?' } as const
const BEGINNERS = CATEGORIES_BY_DIFFICULTY.beginners
const BOHEMIAN_RHAPSODY_CARD = { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' }

const LINKED_SESSION_KEY = 'temazo.linkedSession'

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

type SetupOptions = {
  deckCsv?: string
  transport?: FakeTransport
  connect?: () => Promise<LinkedGameStore>
  storage?: InMemoryStorage
}

async function setup(options: SetupOptions = {}) {
  const created = createTestPhone(options)
  await settle()
  return created
}

function createTestPhone({
  deckCsv = QUEEN_DECK_CSV,
  transport = queenTransport(),
  connect = (): Promise<LinkedGameStore> => new Promise(() => {}),
  storage = new InMemoryStorage(),
}: SetupOptions = {}) {
  const clock = new FakeClock()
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

async function hosting(options: { deckCsv?: string; transport?: FakeTransport } = {}) {
  const database = new InMemoryLinkedGameDatabase()
  const connect = async () => database.connect('host-uid')
  const hosted = await setup({ ...options, connect })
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

async function guestPhone(database: InMemoryLinkedGameDatabase, joinCode: string, name = 'Bea') {
  const guest = await setup({ connect: async () => database.connect(`${name}-phone-uid`) })
  guest.phone.board.startNew()
  const result = await guest.phone.join(joinCode, name)
  if (result.outcome !== 'joined') throw new Error(`Expected to join, got ${result.outcome}`)
  return guest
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

function queenAndLaylaTransport() {
  const transport = queenTransport()
  transport.respond(LAYLA_SEARCH, itunesLayla)
  return transport
}

type Role = 'alone' | 'host' | 'guest'

const ROLES: Role[] = ['alone', 'host', 'guest']

async function playingAs(role: Role, { withBoard }: { withBoard: boolean }) {
  if (role === 'alone') {
    const alone = await setup()
    if (withBoard) alone.phone.board.startNew()
    await alone.phone.start()
    return { phone: alone.phone, driver: alone.phone, clock: alone.clock }
  }
  const host = await hosting()
  if (role === 'host') {
    if (withBoard) host.phone.board.startNew()
    host.phone.startHostedGame('Ana')
    return { phone: host.phone, driver: host.phone, clock: host.clock }
  }
  const connect = async () => host.database.connect('Bea-phone-uid')
  const storage = new InMemoryStorage()
  if (!withBoard) rememberLinkedSession(storage, await guestRejoiningWithoutBoard(host.database, host.joinCode))
  const guest = await setup({ connect, storage })
  if (withBoard) {
    guest.phone.board.startNew()
    await guest.phone.join(host.joinCode, 'Bea')
  }
  host.phone.startHostedGame('Ana')
  return { phone: guest.phone, driver: host.phone, clock: host.clock }
}

async function guestRejoiningWithoutBoard(database: InMemoryLinkedGameDatabase, joinCode: string) {
  const store = database.connect('Bea-phone-uid')
  const board = createBoard({ storage: new InMemoryStorage(), random: fixedRandom(0.3) })
  board.startNew()
  const result = await joinLinkedGame({ store, board, joinCode, name: 'Bea' })
  if (result.outcome !== 'joined') throw new Error(`Expected to join, got ${result.outcome}`)
  return result.guest
}

async function rememberedAs(role: 'host' | 'guest') {
  const host = await hosting()
  if (role === 'host') return { database: host.database, storage: host.storage, uid: 'host-uid', joinCode: host.joinCode }
  const guest = await guestPhone(host.database, host.joinCode)
  return { database: host.database, storage: guest.storage, uid: 'Bea-phone-uid', joinCode: host.joinCode }
}

async function revealedAs(role: Role, options: { withBoard: boolean }) {
  const playing = await playingAs(role, options)
  await playing.clock.run(6000)
  playing.driver.reveal()
  return playing
}

async function guestAtNextTurn(guess: string) {
  const host = await hosting({ deckCsv: QUEEN_AND_LAYLA_DECK_CSV, transport: queenAndLaylaTransport() })
  const guest = await guestPhone(host.database, host.joinCode)
  host.phone.startHostedGame('Ana')
  await host.clock.run(6000)
  guest.phone.board.writeGuess(guess)
  host.phone.reveal()
  const previousColour = turnColourOf(guest.phone)
  const nextTurn = host.phone.nextSong()
  await host.clock.run(6000)
  await nextTurn
  return { host, guest: guest.phone, previousColour }
}

function guessesOf(phone: Phone) {
  if (phone.state.kind !== 'playing' || phone.state.role === 'alone') throw new Error('The Phone is not in a Linked Game')
  return phone.state.guesses
}

function turnColourOf(phone: Phone): CategoryColour {
  const turn = turnOf(phone)
  if (!('category' in turn)) throw new Error(`No Category on the ${turn.stage} stage`)
  return categoryColour(turn.category.id)
}

function squaresOf(board: Board, matches: (colour: CategoryColour) => boolean): number[] {
  return board.squares.flatMap((square, index) => (matches(square.colour) ? [index] : []))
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
  it('is at home until a Game starts', async () => {
    const { phone } = await setup()

    expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
  })

  it('plays alone in a Game that is not linked, spinning the Roulette over the Difficulty Categories', async () => {
    const { phone } = await setup()

    await phone.start()

    expect(phone.state).toEqual<PhoneState>({
      kind: 'playing',
      role: 'alone',
      turn: { stage: 'roulette', categories: BEGINNERS, category: BEFORE_2000 },
      turnMarking: undefined,
    })
  })

  it('counts down and then drives the Snippet of the Turn', async () => {
    const { phone, clock } = await setup()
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
    const { phone, clock } = await setup()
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
    const { phone, clock } = await setup()

    await playUntilCard(phone, clock)

    expect(turnOf(phone)).toEqual({
      stage: 'card',
      categories: BEGINNERS,
      category: BEFORE_2000,
      card: BOHEMIAN_RHAPSODY_CARD,
    })
  })

  it('reaches the offline stage when the Snippet cannot be found', async () => {
    const { phone, clock } = await setup({ transport: new FakeTransport() })

    await playUntilSnippet(phone, clock)

    expect(turnOf(phone)).toEqual({ stage: 'offline' })
  })

  it('reaches the exhausted stage and keeps playing the same Game after a reshuffle', async () => {
    const { phone, clock } = await setup({ deckCsv: BOHEMIAN_RHAPSODY_DECK_CSV })
    await playUntilCard(phone, clock)
    await phone.nextSong()
    const exhausted = turnOf(phone)

    void phone.reshuffle()

    expect(exhausted).toEqual({ stage: 'exhausted' })
    expect(phone.state).toMatchObject({ kind: 'playing', role: 'alone', turn: { stage: 'roulette' } })
  })

  it('stays at home when the Draw pile allows no Song', async () => {
    const { phone } = await setup({ deckCsv: 'type,url,top,center,bottom' })

    await phone.start()

    expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
  })

  describe('starting', () => {
    it('ignores a start while a previous start is still in progress', async () => {
      let connections = 0
      const { phone } = await setup({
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
      const { phone, clock } = await setup()
      await playUntilSnippet(phone, clock)

      await phone.start()

      expect(turnOf(phone).stage).toBe('snippet')
    })

    it('returns home showing that hosting failed when the Linked Game cannot be reached', async () => {
      const { phone } = await setup({ connect: () => Promise.reject(new Error('offline')) })
      phone.preferences.setLinked(true)

      await phone.start()

      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: true })
    })

    it('retries hosting after hosting failed', async () => {
      const database = new InMemoryLinkedGameDatabase()
      let attempts = 0
      const { phone } = await setup({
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

  describe('resuming a Linked Game after a reload', () => {
    it('starts resuming and returns home when no Linked Game is remembered', async () => {
      const { phone } = createTestPhone()

      expect(phone.state).toEqual<PhoneState>({ kind: 'resuming' })
      await settle()
      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
    })

    it('ignores a start while resuming', async () => {
      const { storage } = await rememberedAs('host')
      const { phone } = createTestPhone({ storage, connect: () => new Promise(() => {}) })

      await phone.start()

      expect(phone.state).toEqual<PhoneState>({ kind: 'resuming' })
    })

    it('resumes a hosted Linked Game in the lobby', async () => {
      const { database, storage, uid, joinCode } = await rememberedAs('host')

      const { phone } = await setup({ storage, connect: async () => database.connect(uid) })

      expect(phone.state).toMatchObject({ kind: 'lobby', joinCode })
    })

    it('resumes a hosted Linked Game that already started, playing as Host', async () => {
      const host = await hosting()
      host.phone.startHostedGame('Ana')

      const { phone } = await setup({ storage: host.storage, connect: host.connect })

      expect(phone.state).toMatchObject({ kind: 'playing', role: 'host', joinCode: host.joinCode })
    })

    it('resumes a followed Linked Game as a Guest', async () => {
      const { database, storage, uid, joinCode } = await rememberedAs('guest')

      const { phone } = await setup({ storage, connect: async () => database.connect(uid) })

      expect(phone.state).toMatchObject({ kind: 'playing', role: 'guest', joinCode })
    })

    it('returns home and forgets a remembered Linked Game that ended', async () => {
      const host = await hosting()
      const { storage } = await guestPhone(host.database, host.joinCode)
      host.phone.leave()
      await settle()
      const connect = async () => host.database.connect('Bea-phone-uid')

      const { phone } = await setup({ storage, connect })

      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
      expect(await resumeLinkedGame({ storage, connect })).toBeUndefined()
    })

    it.each(['host', 'guest'] as const)(
      'ignores and leaves a remembered %s session that resumes once the Phone is already in a Game',
      async (role) => {
        const remembered = await rememberedAs(role)
        const rememberedBeforeJoining = new InMemoryStorage()
        rememberedBeforeJoining.set(LINKED_SESSION_KEY, remembered.storage.get(LINKED_SESSION_KEY) ?? '')
        const other = await hosting()
        let release = () => {}
        const reached = new Promise<void>((resolve) => (release = resolve))
        let connections = 0
        const { phone } = createTestPhone({
          storage: remembered.storage,
          connect: async () => {
            if (connections++ > 0) return other.database.connect('Cleo-uid')
            await reached
            return remembered.database.connect(remembered.uid)
          },
        })
        phone.board.startNew()
        await phone.join(other.joinCode, 'Cleo')

        release()
        await settle()

        expect(phone.state).toMatchObject({ kind: 'playing', role: 'guest', joinCode: other.joinCode })
        const connectAsRemembered = async () => remembered.database.connect(remembered.uid)
        expect(await resumeLinkedGame({ storage: rememberedBeforeJoining, connect: connectAsRemembered })).toBeUndefined()
      },
    )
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

  describe('following a Linked Game as a Guest', () => {
    it('joins the Linked Game and waits for the Host', async () => {
      const host = await hosting()
      host.phone.nameHost('Ana')

      const { phone } = await guestPhone(host.database, host.joinCode)

      expect(phone.state).toEqual<PhoneState>({
        kind: 'playing',
        role: 'guest',
        joinCode: host.joinCode,
        turn: { stage: 'waiting' },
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

    it("follows the Host's Roulette, Snippet and Card without driving the Snippet", async () => {
      const host = await hosting()
      const { phone } = await guestPhone(host.database, host.joinCode)
      const turns = []

      host.phone.startHostedGame('Ana')
      turns.push(turnOf(phone))
      await host.clock.run(6000)
      turns.push(turnOf(phone))
      host.phone.reveal()
      turns.push(turnOf(phone))

      expect(turns).toEqual([
        { stage: 'roulette', categories: BEGINNERS, category: BEFORE_2000 },
        { stage: 'snippet', categories: BEGINNERS, category: BEFORE_2000 },
        { stage: 'card', categories: BEGINNERS, category: BEFORE_2000, card: BOHEMIAN_RHAPSODY_CARD },
      ])
    })

    it('ignores the Turn commands', async () => {
      const host = await hosting()
      const { phone, clock } = await guestPhone(host.database, host.joinCode)
      host.phone.startHostedGame('Ana')
      await host.clock.run(6000)

      phone.reveal()
      phone.pause()
      void phone.nextSong()
      await clock.run(6000)

      expect(turnOf(phone).stage).toBe('snippet')
      expect(turnOf(host.phone)).toMatchObject({ stage: 'snippet', snippet: { playback: 'running' } })
    })

    it('does not join with an unknown Join code', async () => {
      const database = new InMemoryLinkedGameDatabase()
      const { phone } = await setup({ connect: async () => database.connect('Bea-uid') })

      const result = await phone.join('ZZZZ', 'Bea')

      expect(result).toEqual({ outcome: 'unknown-join-code' })
      expect(phone.state.kind).toBe('home')
    })

    it('asks for a Board before joining', async () => {
      const host = await hosting()
      const { phone } = await setup({ connect: async () => host.database.connect('Bea-uid') })

      const result = await phone.join(host.joinCode, 'Bea')

      expect(result).toEqual({ outcome: 'needs-board' })
      expect(phone.state.kind).toBe('home')
    })

    it('remembers the Linked Game it follows', async () => {
      const host = await hosting()
      const { storage } = await guestPhone(host.database, host.joinCode)

      const resumed = await resumeLinkedGame({ storage, connect: async () => host.database.connect('Bea-phone-uid') })

      expect(resumed).toMatchObject({ role: 'guest', session: { joinCode: host.joinCode } })
    })

    it('returns home and forgets the Linked Game when the Host ends it', async () => {
      const host = await hosting()
      const { phone, storage } = await guestPhone(host.database, host.joinCode)
      phone.board.startNew()
      host.phone.startHostedGame('Ana')
      await host.clock.run(6000)
      host.phone.reveal()

      host.phone.leave()
      await settle()

      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
      expect(storage.get('temazo.linkedSession')).toBeNull()
      expect(phone.board.turnMarking).toBeUndefined()
    })

    it('leaves at any time, returning home while the Linked Game goes on', async () => {
      const host = await hosting()
      const { phone, storage } = await guestPhone(host.database, host.joinCode)
      host.phone.startHostedGame('Ana')

      phone.leave()
      await settle()

      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
      expect(storage.get('temazo.linkedSession')).toBeNull()
      expect(host.phone.state).toMatchObject({ kind: 'playing', players: [{ name: 'Ana', host: true }] })
    })
  })

  describe('leaving', () => {
    it('returns home', async () => {
      const { phone, clock } = await setup()
      await playUntilSnippet(phone, clock)

      phone.leave()

      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
    })

    it('puts a Song left mid-Turn back in the Draw pile', async () => {
      const { phone, clock } = await setup()
      await playUntilSnippet(phone, clock)
      phone.leave()

      await playUntilSnippet(phone, clock)
      phone.reveal()

      expect(turnOf(phone)).toMatchObject({ stage: 'card', card: BOHEMIAN_RHAPSODY_CARD })
    })

    it('never moves on with the Turn it left', async () => {
      const { phone, clock } = await setup()
      await phone.start()
      phone.leave()

      await clock.run(6000)

      expect(phone.state.kind).toBe('home')
    })

    it('closes the Turn marking', async () => {
      const { phone, clock } = await setup()
      phone.board.startNew()
      await playUntilCard(phone, clock)

      phone.leave()

      expect(phone.board.turnMarking).toBeUndefined()
    })
  })

  describe('Turn marking', () => {
    it.each(ROLES)('opens on the Card in the Category colour when a Board exists, playing %s', async (role) => {
      const { phone } = await revealedAs(role, { withBoard: true })

      expect(phone.board.turnMarking?.colour).toBe(categoryColour(BEFORE_2000.id))
      expect(turnMarkingOf(phone)).toMatchObject({ fromPreviousTurn: false, awaitingGuess: false, markedIndex: undefined })
    })

    it.each(ROLES)('does not open on the Card when no Board exists, playing %s', async (role) => {
      const { phone } = await revealedAs(role, { withBoard: false })

      expect(turnOf(phone).stage).toBe('card')
      expect(phone.board.turnMarking).toBeUndefined()
      expect(turnMarkingOf(phone)).toBeUndefined()
    })

    it.each(ROLES)('moves to the previous Turn when the next Turn starts, playing %s', async (role) => {
      const { phone, driver } = await revealedAs(role, { withBoard: true })

      void driver.nextSong()

      expect(turnOf(phone).stage).toBe('roulette')
      expect(phone.board.turnMarking?.fromPreviousTurn).toBe(true)
    })

    it.each(ROLES)('closes when leaving, playing %s', async (role) => {
      const { phone } = await revealedAs(role, { withBoard: true })

      phone.leave()

      expect(phone.board.turnMarking).toBeUndefined()
    })

    it('lets the player Mark a square for the Guess handed in this Turn', async () => {
      const { phone, clock } = await setup()
      phone.board.startNew()
      phone.board.writeGuess('Queen')
      phone.board.handInGuess()
      await playUntilCard(phone, clock)
      const [index] = turnMarkingOf(phone)?.markable ?? []

      phone.board.turnMarking?.mark(index)

      expect(turnMarkingOf(phone)).toMatchObject({ awaitingGuess: false, markable: [], markedIndex: index })
    })

    it('shows a previous Turn with a pending Mark once the next Turn starts', async () => {
      const { phone, clock } = await setup()
      phone.board.startNew()
      phone.board.writeGuess('Queen')
      phone.board.handInGuess()
      await playUntilCard(phone, clock)

      void phone.nextSong()

      expect(turnMarkingOf(phone)).toMatchObject({ fromPreviousTurn: true })
    })

    describe('as a Guest', () => {
      it("lets a Guest with a handed-in Guess mark one square of the Turn's Category colour after the Reveal", async () => {
        const host = await hosting()
        const { phone } = await guestPhone(host.database, host.joinCode)
        host.phone.startHostedGame('Ana')
        await host.clock.run(6000)
        phone.board.writeGuess('Antes')
        host.phone.reveal()
        const colour = turnColourOf(phone)
        const [other] = squaresOf(phone.board, (current) => current !== colour)
        const [first, second] = squaresOf(phone.board, (current) => current === colour)

        expect(phone.board.turnMarking?.mark(other)).toBe(false)
        expect(phone.board.turnMarking?.mark(first)).toBe(true)
        expect(phone.board.turnMarking?.mark(second)).toBe(false)
        expect(phone.board.squares.filter((square) => square.marked)).toEqual([{ colour, marked: true, guess: 'Antes' }])
      })

      it('gives a Guest no Turn marking before the Reveal', async () => {
        const host = await hosting()
        const { phone } = await guestPhone(host.database, host.joinCode)
        host.phone.startHostedGame('Ana')
        await host.clock.run(6000)
        phone.board.writeGuess('Antes')
        phone.board.handInGuess()

        expect(turnMarkingOf(phone)).toBeUndefined()
      })

      it('keeps a Guest without a handed-in Guess from marking in that Turn', async () => {
        const host = await hosting()
        const { phone } = await guestPhone(host.database, host.joinCode)
        host.phone.startHostedGame('Ana')
        await host.clock.run(6000)
        host.phone.reveal()
        const [square] = squaresOf(phone.board, (colour) => colour === turnColourOf(phone))

        expect(phone.board.turnMarking?.mark(square)).toBe(false)
        expect(phone.board.squares.some((current) => current.marked)).toBe(false)
      })

      it('hands in the Guest draft when the Host reveals the Card', async () => {
        const host = await hosting()
        const { phone } = await guestPhone(host.database, host.joinCode)
        host.phone.startHostedGame('Ana')
        await host.clock.run(6000)
        phone.board.writeGuess('Antes')

        host.phone.reveal()

        expect(guessesOf(host.phone)[1]).toEqual({ name: 'Bea', host: false, handedIn: true, text: 'Antes' })
        expect(guessesOf(phone)[1]).toEqual({ name: 'Bea', host: false, handedIn: true, text: 'Antes' })
      })

      it('resets the Guest Guess for the next Turn', async () => {
        const { host, guest } = await guestAtNextTurn('Antes')

        expect(guessesOf(host.phone)[1]).toEqual({ name: 'Bea', host: false, handedIn: false })
        expect(guest.board.guess).toEqual({ status: 'draft', text: '' })
      })

      it("lets a Guest mark the previous Turn's colour while the next Turn plays", async () => {
        const { guest, previousColour } = await guestAtNextTurn('Antes')
        const [square] = squaresOf(guest.board, (colour) => colour === previousColour)

        expect(turnMarkingOf(guest)?.fromPreviousTurn).toBe(true)
        expect(guest.board.turnMarking?.mark(square)).toBe(true)
        expect(guest.board.squares[square]).toEqual({ colour: previousColour, marked: true, guess: 'Antes' })
      })

      it("keeps the next Turn's Guess and the previous Turn's pending Mark apart for a Guest", async () => {
        const { host, guest, previousColour } = await guestAtNextTurn('Antes')

        guest.board.writeGuess('Después')
        guest.board.handInGuess()
        guest.board.turnMarking?.mark(squaresOf(guest.board, (colour) => colour === previousColour)[0])

        expect(guest.board.guess).toEqual({ status: 'handedIn', text: 'Después' })
        expect(guest.board.squares.filter((square) => square.marked)).toEqual([
          { colour: previousColour, marked: true, guess: 'Antes' },
        ])
        expect(guessesOf(host.phone)[1]).toEqual({ name: 'Bea', host: false, handedIn: true })
      })

      it('attributes no tick to the next Turn for a late Mark', async () => {
        const { host, guest, previousColour } = await guestAtNextTurn('Antes')
        const marked = guest.board.turnMarking?.mark(squaresOf(guest.board, (colour) => colour === previousColour)[0])

        host.phone.reveal()

        expect(marked).toBe(true)
        expect(guessesOf(host.phone)[1]).toEqual({ name: 'Bea', host: false, handedIn: false })
      })

      it("ends a Guest's previous Turn marking at the next Reveal", async () => {
        const { host, guest, previousColour } = await guestAtNextTurn('Antes')
        const previous = guest.board.turnMarking
        guest.board.writeGuess('Después')

        host.phone.reveal()

        expect(previous?.mark(squaresOf(guest.board, (colour) => colour === previousColour)[0])).toBe(false)
        expect(guest.board.turnMarking?.fromPreviousTurn).toBe(false)
        expect(guest.board.turnMarking?.awaitingGuess).toBe('Después')
      })
    })
  })
})
