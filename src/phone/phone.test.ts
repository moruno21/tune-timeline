import { describe, expect, it } from 'vitest'
import { CATEGORIES_BY_DIFFICULTY, categoryColour } from '../game/categories'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck } from '../game/fakes'
import itunesBohemianRhapsody from '../game/fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { InMemoryLinkedGameDatabase } from '../linked/in-memory-linked-game-store'
import type { LinkedGameStore } from '../linked/linked-game-store'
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
  const phone = createPhone({
    includedDecks: singleIncludedDeck(deckCsv),
    transport,
    storage: new InMemoryStorage(),
    random: fixedRandom(0),
    clock,
    connect,
    now: () => 0,
  })
  return { phone, clock }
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

    it('hands back the Linked Game it hosts with the Game settings', async () => {
      const database = new InMemoryLinkedGameDatabase()
      const { phone } = setup({ connect: async () => database.connect('host-uid') })
      phone.preferences.setLinked(true)

      const hosted = await phone.start()

      expect(hosted?.settings).toMatchObject({ linked: true, difficulty: 'beginners' })
      expect(hosted?.host.joinCode).toMatch(/\S/)
      expect(phone.state).toEqual<PhoneState>({ kind: 'home', starting: false, hostingFailed: false })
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
