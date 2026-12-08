import { describe, expect, it } from 'vitest'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck } from './fakes'
import itunesBohemianRhapsody from './fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { createGame, IMPORTED_DECK_ID, type Game, type Turn } from './game'

const BOHEMIAN_RHAPSODY_SEARCH =
  'https://itunes.apple.com/search?term=Queen+Bohemian+Rhapsody&country=ES&entity=song&limit=10'
const BOHEMIAN_RHAPSODY_SNIPPET =
  'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/44/10/de/4410de9b-4b10-c763-baf8-c4911c032248/mzaf_3700911105004619705.plus.aac.p.m4a'

const QUEEN_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv,Bohemian Rhapsody,1975,Queen
song,https://open.spotify.com/track/5ChkMS8OtdzJeqyybCc9R5,Billie Jean,1982,Michael Jackson`

const BEFORE_2000 = { id: 'before-2000', label: '¿Antes del 2000?' }

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function setup(random = fixedRandom(0), storage = new InMemoryStorage()) {
  const transport = new FakeTransport()
  transport.respond(BOHEMIAN_RHAPSODY_SEARCH, itunesBohemianRhapsody)
  const clock = new FakeClock()
  const game = createGame({
    includedDecks: singleIncludedDeck(QUEEN_DECK_CSV),
    transport,
    storage,
    random,
    clock,
  })
  return { game, clock, storage }
}

async function startPlaying(game: Game, clock: FakeClock) {
  const turnStarted = game.nextSong()
  await clock.run(6000)
  await turnStarted
}

describe('Game', () => {
  it('starts idle', () => {
    const { game } = setup()

    expect(game.turn).toEqual({ phase: 'idle' })
  })

  it('spins the Roulette on "Siguiente canción" and lands on a Beginners Category', async () => {
    const { game, clock } = setup()

    game.nextSong()
    await settle()
    clock.advance(2999)
    await settle()

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('counts down without revealing the Song once the 3-second spin ends, keeping the Category', async () => {
    const { game, clock } = setup()

    game.nextSong()
    await settle()
    clock.advance(3000)
    await settle()
    clock.advance(2999)
    await settle()

    expect(game.turn).toEqual({ phase: 'countdown', category: BEFORE_2000 })
  })

  it('plays the Snippet of a Song found on iTunes once the spin and the 3-second countdown end', async () => {
    const { game, clock } = setup()

    game.nextSong()
    await settle()
    clock.advance(3000)
    await settle()
    clock.advance(3000)
    await settle()

    expect(game.turn).toEqual({
      phase: 'playing',
      category: BEFORE_2000,
      snippetUrl: BOHEMIAN_RHAPSODY_SNIPPET,
      playback: 'running',
      take: 1,
    })
  })

  it.each([
    [0, { id: 'before-2000', label: '¿Antes del 2000?' }],
    [0.2, { id: 'year-within-4', label: 'Año ±4' }],
    [0.4, { id: 'solo-or-group', label: '¿Solista o grupo?' }],
    [0.6, { id: 'decade', label: 'Década' }],
    [0.99, { id: 'year-within-2', label: 'Año ±2' }],
  ])('lands the Roulette on the Beginners Category the random source picks (%s)', async (randomValue, category) => {
    const { game } = setup(fixedRandom(randomValue))

    game.nextSong()

    expect(game.turn).toEqual({ phase: 'spinning', category })
  })

  it('may land on the same Category in consecutive turns', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)
    game.reveal()

    game.nextSong()

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('pauses the Snippet on "Parar", keeping the Category', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)

    game.pause()

    expect(game.turn).toMatchObject({ phase: 'playing', category: BEFORE_2000, playback: 'paused', take: 1 })
  })

  it('resumes the paused Snippet from the same position on "Seguir", keeping the Category', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)
    game.pause()

    game.resume()

    expect(game.turn).toMatchObject({ phase: 'playing', category: BEFORE_2000, playback: 'running', take: 1 })
  })

  it('stays on the playing screen when the Snippet ends on its own', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)

    game.snippetEnded()

    expect(game.turn).toEqual({
      phase: 'playing',
      category: BEFORE_2000,
      snippetUrl: BOHEMIAN_RHAPSODY_SNIPPET,
      playback: 'ended',
      take: 1,
    })
  })

  it.each([
    ['playing', () => {}],
    ['paused', (game: Game) => game.pause()],
    ['ended', (game: Game) => game.snippetEnded()],
  ])('restarts the Snippet from its start on "Repetir" when %s, keeping the Category', async (_, reachPlayback) => {
    const { game, clock } = setup()
    await startPlaying(game, clock)
    reachPlayback(game)

    game.replay()

    expect(game.turn).toEqual({
      phase: 'playing',
      category: BEFORE_2000,
      snippetUrl: BOHEMIAN_RHAPSODY_SNIPPET,
      playback: 'running',
      take: 2,
    })
  })

  it('reveals the Card with the Song\'s artist, year and title under the turn\'s Category on "Ver carta"', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)

    game.reveal()

    expect(game.turn).toEqual({
      phase: 'revealed',
      category: BEFORE_2000,
      card: { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' },
    })
  })

  it('spins the Roulette again from the Card on "Siguiente canción"', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)
    game.reveal()

    game.nextSong()

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('ignores "Siguiente canción" while the Roulette is spinning', async () => {
    const { game, clock } = setup()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    const firstTurn = game.nextSong()
    game.nextSong()
    await clock.run(6000)
    await firstTurn

    expect(turns.map((turn) => turn.phase)).toEqual(['idle', 'spinning', 'countdown', 'playing'])
  })

  it('ignores "Siguiente canción" while a countdown is already running', async () => {
    const { game, clock } = setup()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    const firstTurn = game.nextSong()
    await settle()
    clock.advance(3000)
    await settle()
    game.nextSong()
    await clock.run(3000)
    await firstTurn

    expect(turns.map((turn) => turn.phase)).toEqual(['idle', 'spinning', 'countdown', 'playing'])
  })

  it('shows the no-connection state when no provider can be reached', async () => {
    const clock = new FakeClock()
    const game = createGame({
      includedDecks: singleIncludedDeck(QUEEN_DECK_CSV),
      transport: new FakeTransport(),
      storage: new InMemoryStorage(),
      random: fixedRandom(0),
      clock,
    })

    const turnFinished = game.nextSong()
    await clock.run(6000)
    await turnFinished

    expect(game.turn).toEqual({ phase: 'offline' })
  })

  it('spins the Roulette again on "Reintentar" from the no-connection state', async () => {
    const transport = new FakeTransport()
    const clock = new FakeClock()
    const game = createGame({
      includedDecks: singleIncludedDeck(QUEEN_DECK_CSV),
      transport,
      storage: new InMemoryStorage(),
      random: fixedRandom(0),
      clock,
    })
    const offlineTurn = game.nextSong()
    await clock.run(6000)
    await offlineTurn
    transport.respond(BOHEMIAN_RHAPSODY_SEARCH, itunesBohemianRhapsody)

    game.nextSong()

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })
})

describe('Difficulty', () => {
  it('is Beginners on first launch', () => {
    const { game } = setup()

    expect(game.difficulty).toBe('beginners')
  })

  it.each([
    [0, { id: 'exact-year', label: 'Año exacto' }],
    [0.2, { id: 'year-within-3', label: 'Año ±3' }],
    [0.4, { id: 'title', label: 'Título' }],
    [0.6, { id: 'decade', label: 'Década' }],
    [0.99, { id: 'artist', label: 'Artista' }],
  ])('lands the Roulette on the Experts Category the random source picks (%s)', async (randomValue, category) => {
    const { game } = setup(fixedRandom(randomValue))

    game.setDifficulty('experts')
    game.nextSong()

    expect(game.difficulty).toBe('experts')
    expect(game.turn).toEqual({ phase: 'spinning', category })
  })

  it('keeps the chosen Difficulty after the app is reloaded', async () => {
    const firstSession = setup()
    firstSession.game.setDifficulty('experts')

    const { game } = setup(fixedRandom(0), firstSession.storage)
    game.nextSong()

    expect(game.difficulty).toBe('experts')
    expect(game.turn).toEqual({ phase: 'spinning', category: { id: 'exact-year', label: 'Año exacto' } })
  })

  it('falls back to Beginners when the stored Difficulty is unreadable', () => {
    const storage = new InMemoryStorage()
    storage.set('temazo.difficulty', 'impossible')

    const { game } = setup(fixedRandom(0), storage)

    expect(game.difficulty).toBe('beginners')
  })

  it('keeps the current turn\'s Category when the Difficulty changes mid-turn and applies it from the next spin', async () => {
    const { game, clock } = setup()
    const turnStarted = game.nextSong()
    await settle()

    game.setDifficulty('experts')
    await clock.run(6000)
    await turnStarted
    const categoryAfterChange = game.turn.phase === 'playing' ? game.turn.category : undefined
    game.reveal()
    game.nextSong()

    expect(categoryAfterChange).toEqual(BEFORE_2000)
    expect(game.turn).toEqual({ phase: 'spinning', category: { id: 'exact-year', label: 'Año exacto' } })
  })
})

const SMALL_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C
song,https://open.spotify.com/track/DDDDDDDDDDDDDDDDDDDDDD,Song D,1994,Artist D`

const SMALL_DECK_TITLES = ['Song A', 'Song B', 'Song C', 'Song D']

function smallDeckTransport() {
  const transport = new FakeTransport()
  for (const letter of ['A', 'B', 'C', 'D']) {
    const query = new URLSearchParams({
      term: `Artist ${letter} Song ${letter}`,
      country: 'ES',
      entity: 'song',
      limit: '10',
    })
    const track = {
      trackId: letter.charCodeAt(0),
      artistName: `Artist ${letter}`,
      trackName: `Song ${letter}`,
      collectionName: `Album ${letter}`,
      releaseDate: '1990-01-01T12:00:00Z',
      previewUrl: `https://snippets.example/${letter}.m4a`,
    }
    transport.respond(`https://itunes.apple.com/search?${query}`, { results: [track] })
    transport.respond(`https://itunes.apple.com/lookup?id=${track.trackId}&country=ES`, { results: [track] })
  }
  return transport
}

function seededRandom(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

function setupSmallDeck(storage = new InMemoryStorage(), random = seededRandom(42)) {
  const clock = new FakeClock()
  const game = createGame({ includedDecks: singleIncludedDeck(SMALL_DECK_CSV), transport: smallDeckTransport(), storage, random, clock })
  return { game, clock, storage }
}

async function drawTitle(game: Game, clock: FakeClock): Promise<string | undefined> {
  await startPlaying(game, clock)
  game.reveal()
  return game.turn.phase === 'revealed' ? game.turn.card.title : undefined
}

async function drawTitles(game: Game, clock: FakeClock, count: number): Promise<(string | undefined)[]> {
  const titles = []
  for (let drawn = 0; drawn < count; drawn++) titles.push(await drawTitle(game, clock))
  return titles
}

describe('Linking', () => {
  it('is not linked on first launch', () => {
    const { game } = setup()

    expect(game.linked).toBe(false)
  })

  it('is linked once "Conectada" is chosen before the Game starts, also after a reload', () => {
    const firstSession = setup()
    firstSession.game.setLinked(true)

    const { game } = setup(fixedRandom(0), firstSession.storage)

    expect(firstSession.game.linked).toBe(true)
    expect(game.linked).toBe(true)
  })

  it('cannot change while the Game lasts', async () => {
    const { game, clock } = setup()
    game.setLinked(true)
    await startPlaying(game, clock)

    game.setLinked(false)

    expect(game.linked).toBe(true)
  })

  it('can change again once the Game is left', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)
    game.leave()

    game.setLinked(true)

    expect(game.linked).toBe(true)
  })
})

describe('Draw order', () => {
  it('draws every Song of the Deck exactly once', async () => {
    const { game, clock } = setupSmallDeck()

    const titles = await drawTitles(game, clock, 4)

    expect([...titles].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('continues the same draw order after the app is reloaded', async () => {
    const firstSession = setupSmallDeck()
    const titlesBeforeReload = await drawTitles(firstSession.game, firstSession.clock, 2)
    const reloaded = setupSmallDeck(firstSession.storage, seededRandom(7))

    const titlesAfterReload = await drawTitles(reloaded.game, reloaded.clock, 2)

    expect([...titlesBeforeReload, ...titlesAfterReload].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('reports the Deck as exhausted on "Siguiente canción" from the Card after the last Song without spinning', async () => {
    const { game, clock } = setupSmallDeck()
    await drawTitles(game, clock, 4)
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    await game.nextSong()

    expect(turns.map((turn) => turn.phase)).toEqual(['revealed', 'exhausted'])
  })

  it('reports the Deck as exhausted on "Siguiente canción" from the home screen after a reload', async () => {
    const firstSession = setupSmallDeck()
    await drawTitles(firstSession.game, firstSession.clock, 4)
    const { game } = setupSmallDeck(firstSession.storage)

    await game.nextSong()

    expect(game.turn).toEqual({ phase: 'exhausted' })
  })

  it('spins the Roulette without going back home on "Barajar de nuevo" from the exhausted screen', async () => {
    const { game, clock } = setupSmallDeck()
    await drawTitles(game, clock, 4)
    await game.nextSong()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    game.reshuffle()

    expect(turns.map((turn) => turn.phase)).toEqual(['exhausted', 'spinning'])
  })

  it('plays a fresh draw order of every Song after "Barajar de nuevo" from the exhausted screen', async () => {
    const { game, clock } = setupSmallDeck()
    await drawTitles(game, clock, 4)
    await game.nextSong()

    const turnStarted = game.reshuffle()
    await clock.run(6000)
    await turnStarted
    game.reveal()
    const firstTitle = game.turn.phase === 'revealed' ? game.turn.card.title : undefined

    expect([firstTitle, ...(await drawTitles(game, clock, 3))].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('creates a fresh draw order of every Song on "Barajar de nuevo" from settings mid-Deck', async () => {
    const firstSession = setupSmallDeck()
    await drawTitles(firstSession.game, firstSession.clock, 3)
    const { game, clock } = setupSmallDeck(firstSession.storage)

    game.reshuffle()

    expect(game.turn).toEqual({ phase: 'idle' })
    expect([...(await drawTitles(game, clock, 4))].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('ignores draw order entries for Songs no longer in the Deck', async () => {
    const firstSession = setupSmallDeck()
    const clock = new FakeClock()
    const game = createGame({
      includedDecks: singleIncludedDeck(`type,url,top,center,bottom
song,,Song B,1972,Artist B`),
      transport: smallDeckTransport(),
      storage: firstSession.storage,
      random: seededRandom(7),
      clock,
    })

    expect(await drawUntilExhausted(game, clock)).toEqual(['Song B'])
  })

  const legacyIds = ['A', 'B', 'C', 'D'].map((letter) => letter.repeat(22))

  it.each([
    ['a list', [legacyIds[1]]],
    ['a Deck snapshot', { deck: legacyIds, remaining: [legacyIds[1]] }],
  ])('discards the draw order stored by Spotify id as %s once and shuffles a fresh draw order', async (_, legacyDrawOrder) => {
    const storage = new InMemoryStorage()
    storage.set('temazo.drawOrder', JSON.stringify(legacyDrawOrder))
    storage.set('temazo.silentSongs', JSON.stringify([legacyIds[1]]))
    const firstSession = setupSmallDeck(storage)
    const titlesBeforeReload = await drawTitles(firstSession.game, firstSession.clock, 2)
    const reloaded = setupSmallDeck(storage, seededRandom(7))

    const titlesAfterReload = await drawUntilExhausted(reloaded.game, reloaded.clock)

    expect(firstSession.game.silentSongs).toEqual([])
    expect([...titlesBeforeReload, ...titlesAfterReload].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('shuffles a fresh draw order when the stored one is unreadable', async () => {
    const storage = new InMemoryStorage()
    storage.set('temazo.songDrawOrder', '{not json')
    const { game, clock } = setupSmallDeck(storage)

    expect([...(await drawTitles(game, clock, 4))].sort()).toEqual(SMALL_DECK_TITLES)
  })
})

function setupDeck(deckCsv: string, transport = smallDeckTransport()) {
  const clock = new FakeClock()
  const game = createGame({
    includedDecks: [],
    transport,
    storage: new InMemoryStorage(),
    random: seededRandom(42),
    clock,
  })
  game.importDeck(deckCsv, 'deck.csv')
  return { game, clock }
}

describe('Deck parsing', () => {
  it('rejects a row without a valid Spotify track link and still loads the rest of the Deck', async () => {
    const { game, clock } = setupDeck(`type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://example.com/not-spotify,Broken Song,1970,Broken Artist
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B`)

    expect(game.rejectedRows).toEqual([
      {
        line: 3,
        row: 'song,https://example.com/not-spotify,Broken Song,1970,Broken Artist',
        reason: 'invalid-spotify-link',
      },
    ])
    expect([...(await drawTitles(game, clock, 2))].sort()).toEqual(['Song A', 'Song B'])
  })

  it.each(['', 'nineteen seventy', '1970s', '19.5', '0', '99999'])(
    'rejects a row whose year is not a four-digit year (%j)',
    async (year) => {
      const { game, clock } = setupDeck(`type,url,top,center,bottom
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Broken Song,${year},Artist C
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A`)

      expect(game.rejectedRows).toEqual([
        {
          line: 2,
          row: `song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Broken Song,${year},Artist C`,
          reason: 'invalid-year',
        },
      ])
      expect(await drawTitles(game, clock, 1)).toEqual(['Song A'])
    },
  )

  it('accepts Spotify track links with a share query, a localised path, no scheme, www or as a URI', async () => {
    const { game, clock } = setupDeck(`type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA?si=1a2b3c4d5e6f,Song A,1961,Artist A
song,https://open.spotify.com/intl-es/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B
song,spotify:track:CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C
song,https://open.spotify.com/album/DDDDDDDDDDDDDDDDDDDDDD,Song D,1994,Artist D
song,open.spotify.com/track/DDDDDDDDDDDDDDDDDDDDDD,Song D,1994,Artist D`)

    expect(game.rejectedRows.map(({ line, reason }) => ({ line, reason }))).toEqual([
      { line: 5, reason: 'invalid-spotify-link' },
    ])
    expect([...(await drawTitles(game, clock, 4))].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('accepts a www Spotify track link', async () => {
    const { game, clock } = setupDeck(`type,url,top,center,bottom
song,http://www.open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A`)

    expect(game.rejectedRows).toEqual([])
    expect(await drawTitles(game, clock, 1)).toEqual(['Song A'])
  })

  it('accepts a row without a Spotify link', async () => {
    const { game, clock } = setupDeck(`type,url,top,center,bottom
song,,Song A,1961,Artist A
song,  ,Song B,1972,Artist B`)

    expect(game.rejectedRows).toEqual([])
    expect([...(await drawTitles(game, clock, 2))].sort()).toEqual(['Song A', 'Song B'])
  })

  it('rejects a row repeating the artist and title of an earlier row, ignoring case, accents and extra whitespace', async () => {
    const { game, clock } = setupDeck(`type,url,top,center,bottom
song,,Song A,1961,Artist A
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,  sóng   a ,1961,ARTIST  Á`)

    expect(game.rejectedRows.map(({ line, reason }) => ({ line, reason }))).toEqual([
      { line: 3, reason: 'duplicate-song' },
    ])
    expect(await drawTitles(game, clock, 1)).toEqual(['Song A'])
    await game.nextSong()
    expect(game.turn).toEqual({ phase: 'exhausted' })
  })

  it('accepts rows sharing a Spotify link when their artist and title differ', async () => {
    const { game, clock } = setupDeck(`type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA?si=abc,Song B,1972,Artist B`)

    expect(game.rejectedRows).toEqual([])
    expect([...(await drawTitles(game, clock, 2))].sort()).toEqual(['Song A', 'Song B'])
  })

  it('ignores rows whose type is not song and blank lines without rejecting them', async () => {
    const { game, clock } = setupDeck(`type,url,top,center,bottom
title,,Temazo,,
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A

back,not a link,,abc,
`)

    expect(game.rejectedRows).toEqual([])
    expect(await drawTitles(game, clock, 1)).toEqual(['Song A'])
    await game.nextSong()
    expect(game.turn).toEqual({ phase: 'exhausted' })
  })

  it('reads quoted fields that contain commas', async () => {
    const transport = new FakeTransport()
    const query = new URLSearchParams({
      term: 'Lennon, McCartney Hello, "Goodbye"',
      country: 'ES',
      entity: 'song',
      limit: '10',
    })
    const track = {
      trackId: 1,
      artistName: 'Lennon, McCartney',
      trackName: 'Hello, "Goodbye"',
      collectionName: 'Album',
      releaseDate: '1967-11-24T12:00:00Z',
      previewUrl: 'https://snippets.example/hello-goodbye.m4a',
    }
    transport.respond(`https://itunes.apple.com/search?${query}`, { results: [track] })
    transport.respond(`https://itunes.apple.com/lookup?id=${track.trackId}&country=ES`, { results: [track] })
    const { game, clock } = setupDeck(
      `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,"Hello, ""Goodbye""",1967,"Lennon, McCartney"`,
      transport,
    )

    await startPlaying(game, clock)
    game.reveal()

    expect(game.rejectedRows).toEqual([])
    expect(game.turn).toMatchObject({
      phase: 'revealed',
      card: { artist: 'Lennon, McCartney', year: 1967, title: 'Hello, "Goodbye"' },
    })
  })
})

const INCLUDED_DECK_AB_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B`

const IMPORTED_DECK_CD_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C
song,https://open.spotify.com/track/DDDDDDDDDDDDDDDDDDDDDD,Song D,1994,Artist D`

function setupWithIncludedDeckAB(storage = new InMemoryStorage(), random = seededRandom(42)) {
  const clock = new FakeClock()
  const game = createGame({
    includedDecks: singleIncludedDeck(INCLUDED_DECK_AB_CSV),
    transport: smallDeckTransport(),
    storage,
    random,
    clock,
  })
  return { game, clock, storage }
}

async function drawUntilExhausted(game: Game, clock: FakeClock): Promise<(string | undefined)[]> {
  const titles = []
  for (;;) {
    const turnStarted = game.nextSong()
    await clock.run(6000)
    await turnStarted
    if (game.turn.phase === 'exhausted') return titles
    game.reveal()
    titles.push(game.turn.phase === 'revealed' ? game.turn.card.title : undefined)
  }
}

describe('Imported Deck', () => {
  it('adds the imported CSV as one more Deck named after its file, selected alongside the Included Decks', () => {
    const { game } = setupWithIncludedDeckAB()

    game.importDeck(IMPORTED_DECK_CD_CSV, 'Mis temazos.csv')

    expect(game.decks).toEqual([
      { id: 'deck', name: 'Mazo', selected: true },
      { id: IMPORTED_DECK_ID, name: 'Mis temazos', selected: true },
    ])
    expect(game.allowedSongCount).toBe(4)
  })

  it('draws from the Included Decks and the imported Deck together', async () => {
    const { game, clock } = setupWithIncludedDeckAB()

    game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song A', 'Song B', 'Song C', 'Song D'])
  })

  it('keeps the selection of the Included Decks when a CSV is imported', async () => {
    const { game, clock } = setupWithIncludedDeckAB()
    game.setDeckSelected('deck', false)

    game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect(game.decks.map(({ selected }) => selected)).toEqual([false, true])
    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song C', 'Song D'])
  })

  it('keeps the imported Deck and its selection after the app is reloaded', async () => {
    const firstSession = setupWithIncludedDeckAB()
    firstSession.game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')
    firstSession.game.setDeckSelected('deck', false)
    const firstTitle = await drawTitle(firstSession.game, firstSession.clock)
    const { game, clock } = setupWithIncludedDeckAB(firstSession.storage)

    const titlesAfterReload = await drawUntilExhausted(game, clock)

    expect(game.decks).toEqual([
      { id: 'deck', name: 'Mazo', selected: false },
      { id: IMPORTED_DECK_ID, name: 'cd', selected: true },
    ])
    expect([firstTitle, ...titlesAfterReload].sort()).toEqual(['Song C', 'Song D'])
  })

  it('stops drawing the imported Deck once it is deselected, also after the app is reloaded', async () => {
    const firstSession = setupWithIncludedDeckAB()
    firstSession.game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    firstSession.game.setDeckSelected(IMPORTED_DECK_ID, false)
    const { game, clock } = setupWithIncludedDeckAB(firstSession.storage)

    expect(game.decks.map(({ selected }) => selected)).toEqual([true, false])
    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song A', 'Song B'])
  })

  it('applies the Decade filter to the imported Deck as to any other', async () => {
    const { game, clock } = setupWithIncludedDeckAB()
    game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    game.setDecadeAllowed(1960, false)
    game.setDecadeAllowed(1980, false)

    expect(game.allowedSongCount).toBe(2)
    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song B', 'Song D'])
  })

  it('selects a newly imported Deck even when the previous one was deselected', () => {
    const { game } = setupWithIncludedDeckAB()
    game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')
    game.setDeckSelected(IMPORTED_DECK_ID, false)

    game.importDeck(IMPORTED_DECK_CD_CSV, 'otra vez.csv')

    expect(game.decks).toEqual([
      { id: 'deck', name: 'Mazo', selected: true },
      { id: IMPORTED_DECK_ID, name: 'otra vez', selected: true },
    ])
  })

  it('reports the rejected rows of the imported CSV, also after the app is reloaded', () => {
    const { game, storage } = setupWithIncludedDeckAB()

    game.importDeck(
      `type,url,top,center,bottom
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C
song,https://open.spotify.com/track/DDDDDDDDDDDDDDDDDDDDDD,Song D,199x,Artist D`,
      'cd.csv',
    )
    const reloaded = setupWithIncludedDeckAB(storage)

    const expectedRejectedRows = [
      {
        line: 3,
        row: 'song,https://open.spotify.com/track/DDDDDDDDDDDDDDDDDDDDDD,Song D,199x,Artist D',
        reason: 'invalid-year',
      },
    ]
    expect(game.rejectedRows).toEqual(expectedRejectedRows)
    expect(reloaded.game.rejectedRows).toEqual(expectedRejectedRows)
  })

  it('removes the imported Deck from settings and stops drawing its Songs from the next turn, also after a reload', async () => {
    const firstSession = setupWithIncludedDeckAB(new InMemoryStorage(), fixedRandom(0.99))
    firstSession.game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')
    await settle()

    firstSession.game.removeImportedDeck()
    const reloaded = setupWithIncludedDeckAB(firstSession.storage)

    expect(firstSession.game.decks).toEqual([{ id: 'deck', name: 'Mazo', selected: true }])
    expect(firstSession.game.rejectedRows).toEqual([])
    expect(reloaded.game.decks).toEqual([{ id: 'deck', name: 'Mazo', selected: true }])
    expect((await drawUntilExhausted(firstSession.game, firstSession.clock)).sort()).toEqual(['Song A', 'Song B'])
  })

  it('looks up the next Snippet again right after a Deck is imported', async () => {
    const transport = smallDeckTransport()
    const game = createGame({
      includedDecks: [],
      transport,
      storage: new InMemoryStorage(),
      random: seededRandom(42),
      clock: new FakeClock(),
    })
    await settle()
    const requestsBeforeImport = transport.requests.length

    game.importDeck(
      `type,url,top,center,bottom
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C`,
      'c.csv',
    )
    await settle()

    expect(transport.requests.slice(requestsBeforeImport)).toEqual([
      'https://itunes.apple.com/search?term=Artist+C+Song+C&country=ES&entity=song&limit=10',
    ])
  })

  it('keeps the current Decks and draw order when the imported CSV has no valid Song', async () => {
    const firstSession = setupWithIncludedDeckAB()
    const firstTitle = await drawTitle(firstSession.game, firstSession.clock)

    const imported = firstSession.game.importDeck(
      `not,a,deck
song,https://example.com/not-spotify,Broken Song,1970,Broken Artist`,
      'broken.csv',
    )
    const { game, clock } = setupWithIncludedDeckAB(firstSession.storage)

    expect(imported).toBe(false)
    expect(game.decks).toEqual([{ id: 'deck', name: 'Mazo', selected: true }])
    expect([firstTitle, ...(await drawUntilExhausted(game, clock))].sort()).toEqual(['Song A', 'Song B'])
  })

  it('keeps drawn Songs drawn and shuffles the imported ones into the remaining order mid-game', async () => {
    const { game, clock } = setupWithIncludedDeckAB()
    const firstTitle = await drawTitle(game, clock)

    game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect([firstTitle, ...(await drawUntilExhausted(game, clock))].sort()).toEqual([
      'Song A',
      'Song B',
      'Song C',
      'Song D',
    ])
  })

  it('goes back home to draw the imported Songs when a Deck is imported from the exhausted screen', async () => {
    const { game, clock } = setupWithIncludedDeckAB()
    await drawUntilExhausted(game, clock)

    game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect(game.turn).toEqual({ phase: 'idle' })
    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song C', 'Song D'])
  })

  it('adds Songs new to the Deck to a stored draw order without bringing back drawn Songs', async () => {
    const firstSession = setupWithIncludedDeckAB()
    const firstTitle = await drawTitle(firstSession.game, firstSession.clock)
    const clock = new FakeClock()
    const game = createGame({
      includedDecks: singleIncludedDeck(`${INCLUDED_DECK_AB_CSV}\nsong,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C`),
      transport: smallDeckTransport(),
      storage: firstSession.storage,
      random: seededRandom(7),
      clock,
    })

    const titlesAfterUpdate = await drawUntilExhausted(game, clock)

    expect([firstTitle, ...titlesAfterUpdate].sort()).toEqual(['Song A', 'Song B', 'Song C'])
  })
})

const deckCsvOf = (...letters: string[]) =>
  ['type,url,top,center,bottom', ...letters.map((letter) => `song,,Song ${letter},1990,Artist ${letter}`)].join('\n')

const THREE_INCLUDED_DECKS = [
  { id: 'pop', name: 'Pop', csv: deckCsvOf('A', 'B') },
  { id: 'rock', name: 'Rock', csv: deckCsvOf('B', 'C') },
  { id: 'latin', name: 'Latino', csv: deckCsvOf('D') },
]

function setupThreeDecks(storage = new InMemoryStorage(), random = seededRandom(42)) {
  const clock = new FakeClock()
  const game = createGame({
    includedDecks: THREE_INCLUDED_DECKS,
    transport: smallDeckTransport(),
    storage,
    random,
    clock,
  })
  return { game, clock, storage }
}

describe('Included Decks', () => {
  it('lists every Included Deck by name, all selected on first launch', () => {
    const { game } = setupThreeDecks()

    expect(game.decks).toEqual([
      { id: 'pop', name: 'Pop', selected: true },
      { id: 'rock', name: 'Rock', selected: true },
      { id: 'latin', name: 'Latino', selected: true },
    ])
  })

  it('counts the Songs of each Deck, whether it is selected or not', () => {
    const { game } = setupThreeDecks()

    game.setDeckSelected('rock', false)
    game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect(game.decks.map(({ id }) => game.deckSongCount(id))).toEqual([2, 2, 1, 2])
  })

  it('counts the Songs the selection allows, once each when two selected Decks share a Song', () => {
    const { game } = setupThreeDecks()
    const allDecks = game.allowedSongCount

    game.setDeckSelected('latin', false)
    const popAndRock = game.allowedSongCount
    game.setDeckSelected('pop', false)

    expect([allDecks, popAndRock, game.allowedSongCount]).toEqual([4, 3, 2])
  })

  it('draws only from the selected Decks, a Song shared by two of them once', async () => {
    const { game, clock } = setupThreeDecks()

    game.setDeckSelected('latin', false)

    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song A', 'Song B', 'Song C'])
  })

  it('keeps the selection after the app is reloaded', async () => {
    const firstSession = setupThreeDecks()
    firstSession.game.setDeckSelected('rock', false)

    const { game, clock } = setupThreeDecks(firstSession.storage)

    expect(game.decks.map(({ selected }) => selected)).toEqual([true, false, true])
    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song A', 'Song B', 'Song D'])
  })

  it('never brings back a drawn Song when its Deck is deselected and selected again mid-game', async () => {
    const { game, clock } = setupThreeDecks()
    game.setDeckSelected('rock', false)
    game.setDeckSelected('latin', false)
    const firstTitle = await drawTitle(game, clock)

    game.setDeckSelected('pop', false)
    game.setDeckSelected('rock', true)
    const rockTitles = await drawTitles(game, clock, 1)
    game.setDeckSelected('pop', true)
    game.setDeckSelected('latin', true)
    const remainingTitles = await drawUntilExhausted(game, clock)

    expect([firstTitle, ...rockTitles, ...remainingTitles].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('shuffles the Songs of a newly selected Deck into the remaining draw order', async () => {
    const positionsOfSongD = new Set<number>()
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { game, clock } = setupThreeDecks(new InMemoryStorage(), seededRandom(seed))
      game.setDeckSelected('latin', false)
      await drawTitle(game, clock)
      game.setDeckSelected('latin', true)
      positionsOfSongD.add((await drawUntilExhausted(game, clock)).indexOf('Song D'))
    }

    expect(positionsOfSongD.size).toBeGreaterThan(1)
  })

  it('stops drawing the Songs of a deselected Deck from the next turn, even once looked up ahead', async () => {
    const { game, clock } = setupThreeDecks(new InMemoryStorage(), fixedRandom(0.99))
    await settle()

    game.setDeckSelected('latin', false)

    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song A', 'Song B', 'Song C'])
  })

  it('reshuffles exactly the current selection on "Barajar de nuevo" once it is exhausted', async () => {
    const { game, clock } = setupThreeDecks()
    game.setDeckSelected('pop', false)
    game.setDeckSelected('latin', false)
    const firstRound = await drawUntilExhausted(game, clock)

    const turnStarted = game.reshuffle()
    await clock.run(6000)
    await turnStarted
    game.reveal()
    const firstTitle = game.turn.phase === 'revealed' ? game.turn.card.title : undefined

    expect(firstRound.sort()).toEqual(['Song B', 'Song C'])
    expect([firstTitle, ...(await drawUntilExhausted(game, clock))].sort()).toEqual(['Song B', 'Song C'])
  })

  it('does not start a turn when the selection allows no Song', async () => {
    const { game } = setupThreeDecks()
    for (const { id } of game.decks) game.setDeckSelected(id, false)

    await game.nextSong()

    expect(game.allowedSongCount).toBe(0)
    expect(game.turn).toEqual({ phase: 'idle' })
  })
})

const decadeDeckCsvOf = (...songs: [string, number][]) =>
  ['type,url,top,center,bottom', ...songs.map(([letter, year]) => `song,,Song ${letter},${year},Artist ${letter}`)].join('\n')

const DECADE_DECKS = [
  { id: 'oldies', name: 'Oldies', csv: decadeDeckCsvOf(['A', 1961], ['B', 1972]) },
  { id: 'modern', name: 'Modern', csv: decadeDeckCsvOf(['B', 1972], ['C', 1983], ['D', 1989]) },
]

function setupDecadeDecks(storage = new InMemoryStorage(), random = seededRandom(42)) {
  const clock = new FakeClock()
  const game = createGame({
    includedDecks: DECADE_DECKS,
    transport: smallDeckTransport(),
    storage,
    random,
    clock,
  })
  return { game, clock, storage }
}

describe('Decade filter', () => {
  it('lists every decade with a Song in the available Decks, all allowed on first launch', () => {
    const { game } = setupDecadeDecks()
    game.setDeckSelected('oldies', false)

    expect(game.decades).toEqual([
      { decade: 1960, allowed: true },
      { decade: 1970, allowed: true },
      { decade: 1980, allowed: true },
    ])
  })

  it('draws only the Songs of the selected Decks released in an allowed decade', async () => {
    const { game, clock } = setupDecadeDecks()

    game.setDecadeAllowed(1970, false)

    expect(game.decades).toEqual([
      { decade: 1960, allowed: true },
      { decade: 1970, allowed: false },
      { decade: 1980, allowed: true },
    ])
    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song A', 'Song C', 'Song D'])
  })

  it('counts the Songs allowed by both the Deck selection and the Decade filter', () => {
    const { game } = setupDecadeDecks()
    const everything = game.allowedSongCount

    game.setDecadeAllowed(1980, false)
    const withoutEighties = game.allowedSongCount
    game.setDeckSelected('modern', false)

    expect([everything, withoutEighties, game.allowedSongCount]).toEqual([4, 2, 2])
  })

  it('keeps the filter after the app is reloaded', async () => {
    const firstSession = setupDecadeDecks()
    firstSession.game.setDecadeAllowed(1960, false)

    const { game, clock } = setupDecadeDecks(firstSession.storage)

    expect(game.decades.map(({ allowed }) => allowed)).toEqual([false, true, true])
    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song B', 'Song C', 'Song D'])
  })

  it('shuffles the Songs of a newly allowed decade into the remaining draw order without bringing back drawn Songs', async () => {
    const positionsOfSongA = new Set<number>()
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { game, clock } = setupDecadeDecks(new InMemoryStorage(), seededRandom(seed))
      game.setDecadeAllowed(1960, false)
      game.reshuffle()
      const firstTitle = await drawTitle(game, clock)
      game.setDecadeAllowed(1960, true)
      const remainingTitles = await drawUntilExhausted(game, clock)
      expect([firstTitle, ...remainingTitles].sort()).toEqual(SMALL_DECK_TITLES)
      positionsOfSongA.add(remainingTitles.indexOf('Song A'))
    }

    expect(positionsOfSongA.size).toBeGreaterThan(1)
  })

  it('never brings back a drawn Song when its decade is disallowed and allowed again mid-game', async () => {
    const { game, clock } = setupDecadeDecks()
    const firstTitle = await drawTitle(game, clock)

    game.setDecadeAllowed(1960, false)
    game.setDecadeAllowed(1970, false)
    game.setDecadeAllowed(1980, false)
    game.setDecadeAllowed(1960, true)
    game.setDecadeAllowed(1970, true)
    game.setDecadeAllowed(1980, true)

    expect([firstTitle, ...(await drawUntilExhausted(game, clock))].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('stops drawing the Songs of a disallowed decade from the next turn, even once looked up ahead', async () => {
    const { game, clock } = setupDecadeDecks(new InMemoryStorage(), fixedRandom(0.99))
    await settle()

    game.setDecadeAllowed(1980, false)

    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song A', 'Song B'])
  })

  it('does not start a turn when the filter allows no Song', async () => {
    const { game } = setupDecadeDecks()
    game.setDeckSelected('oldies', false)
    game.setDecadeAllowed(1970, false)
    game.setDecadeAllowed(1980, false)

    await game.nextSong()

    expect(game.allowedSongCount).toBe(0)
    expect(game.turn).toEqual({ phase: 'idle' })
  })
})

describe('Leaving a Game', () => {
  it('goes back home from the playing screen', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)

    game.leave()

    expect(game.turn).toEqual({ phase: 'idle' })
  })

  it('goes back home from the Card', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)
    game.reveal()

    game.leave()

    expect(game.turn).toEqual({ phase: 'idle' })
  })

  it('goes back home from the exhausted screen', async () => {
    const { game, clock } = setupSmallDeck()
    await drawTitles(game, clock, 4)
    await game.nextSong()

    game.leave()

    expect(game.turn).toEqual({ phase: 'idle' })
  })

  it('goes back home from the no-connection screen', async () => {
    const clock = new FakeClock()
    const game = createGame({
      includedDecks: singleIncludedDeck(QUEEN_DECK_CSV),
      transport: new FakeTransport(),
      storage: new InMemoryStorage(),
      random: fixedRandom(0),
      clock,
    })
    const offlineTurn = game.nextSong()
    await clock.run(6000)
    await offlineTurn

    game.leave()

    expect(game.turn).toEqual({ phase: 'idle' })
  })

  it('goes back home while the Roulette spins and never moves on with the cancelled Turn', async () => {
    const { game, clock } = setup()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))
    const cancelledTurn = game.nextSong()
    await settle()

    game.leave()
    await clock.run(6000)
    await cancelledTurn

    expect(turns.map((turn) => turn.phase)).toEqual(['idle', 'spinning', 'idle'])
  })

  it('goes back home during the countdown and never plays the cancelled Turn\'s Snippet', async () => {
    const { game, clock } = setup()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))
    const cancelledTurn = game.nextSong()
    await settle()
    clock.advance(3000)
    await settle()

    game.leave()
    await clock.run(6000)
    await cancelledTurn

    expect(turns.map((turn) => turn.phase)).toEqual(['idle', 'spinning', 'countdown', 'idle'])
  })

  it('never shows the no-connection screen for a Turn cancelled during the countdown', async () => {
    const clock = new FakeClock()
    const game = createGame({
      includedDecks: singleIncludedDeck(QUEEN_DECK_CSV),
      transport: new FakeTransport(),
      storage: new InMemoryStorage(),
      random: fixedRandom(0),
      clock,
    })
    const cancelledTurn = game.nextSong()
    await settle()
    clock.advance(3000)
    await settle()

    game.leave()
    await clock.run(6000)
    await cancelledTurn

    expect(game.turn).toEqual({ phase: 'idle' })
  })

  it.each([
    ['the Roulette spins', 0],
    ['the countdown runs', 3000],
  ])('starts a clean Turn in a new Game right after leaving while %s', async (_, elapsedBeforeLeaving) => {
    const { game, clock } = setup()
    game.nextSong()
    await settle()
    clock.advance(elapsedBeforeLeaving)
    await settle()
    game.leave()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    const newTurn = game.nextSong()
    await clock.run(6000)
    await newTurn

    expect(turns).toEqual([
      { phase: 'idle' },
      { phase: 'spinning', category: BEFORE_2000 },
      { phase: 'countdown', category: BEFORE_2000 },
      { phase: 'playing', category: BEFORE_2000, snippetUrl: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'running', take: 1 },
    ])
  })

  it.each([
    ['the Roulette spins', 0],
    ['the countdown runs', 3000],
  ])('draws the Song of a Turn cancelled while %s later', async (_, elapsedBeforeLeaving) => {
    const { game, clock } = setupSmallDeck()
    const cancelledTurn = game.nextSong()
    await settle()
    clock.advance(elapsedBeforeLeaving)
    await settle()
    game.leave()
    await clock.run(6000)
    await cancelledTurn

    const titles = await drawUntilExhausted(game, clock)

    expect([...titles].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('draws a Song again later when its Card was not revealed before leaving', async () => {
    const { game, clock } = setupSmallDeck()
    await startPlaying(game, clock)
    game.leave()

    const titles = await drawUntilExhausted(game, clock)

    expect([...titles].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('never draws a revealed Song again after leaving, continuing the draw order in the next Game', async () => {
    const { game, clock } = setupSmallDeck()
    const titlesBeforeLeaving = await drawTitles(game, clock, 2)
    game.leave()

    const titlesAfterLeaving = await drawUntilExhausted(game, clock)

    expect(titlesAfterLeaving).toHaveLength(2)
    expect([...titlesBeforeLeaving, ...titlesAfterLeaving].sort()).toEqual(SMALL_DECK_TITLES)
  })
})
