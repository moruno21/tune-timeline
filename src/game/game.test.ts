import { describe, expect, it } from 'vitest'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck, pressNextSong } from './fakes'
import itunesBohemianRhapsody from './fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { createDrawPile } from './draw-pile'
import { createGame, type Game, type Turn } from './game'
import { snapshotSettings } from './game-settings'
import { createPreferences } from './preferences'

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
  const dependencies = { includedDecks: singleIncludedDeck(QUEEN_DECK_CSV), transport, storage, random, clock }
  const drawPile = createDrawPile(dependencies)
  const preferences = createPreferences({ storage })
  const game = createGame(dependencies, drawPile)
  return { game, clock, storage, preferences, snapshot: () => snapshotSettings(preferences, drawPile) }
}

async function startPlaying(game: Game, clock: FakeClock) {
  const turnStarted = pressNextSong(game)
  await clock.run(6000)
  await turnStarted
}

describe('Game', () => {
  it('starts idle', () => {
    const { game } = setup()

    expect(game.turn).toEqual({ phase: 'idle' })
  })

  it('does not spin on "Siguiente canción" before the Game has started', async () => {
    const { game } = setup()

    await game.nextSong()

    expect(game.turn).toEqual({ phase: 'idle' })
    expect(game.settings).toBeUndefined()
  })

  it('spins the Roulette on "Siguiente canción" and lands on a Beginners Category', async () => {
    const { game, clock } = setup()

    pressNextSong(game)
    await settle()
    clock.advance(2999)
    await settle()

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('counts down without revealing the Song once the 3-second spin ends, keeping the Category', async () => {
    const { game, clock } = setup()

    pressNextSong(game)
    await settle()
    clock.advance(3000)
    await settle()
    clock.advance(2999)
    await settle()

    expect(game.turn).toEqual({ phase: 'countdown', category: BEFORE_2000 })
  })

  it('plays the Snippet of a Song found on iTunes once the spin and the 3-second countdown end', async () => {
    const { game, clock } = setup()

    pressNextSong(game)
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

    pressNextSong(game)

    expect(game.turn).toEqual({ phase: 'spinning', category })
  })

  it('may land on the same Category in consecutive turns', async () => {
    const { game, clock } = setup()
    await startPlaying(game, clock)
    game.reveal()

    pressNextSong(game)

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

    pressNextSong(game)

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('ignores "Siguiente canción" while the Roulette is spinning', async () => {
    const { game, clock } = setup()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    const firstTurn = pressNextSong(game)
    pressNextSong(game)
    await clock.run(6000)
    await firstTurn

    expect(turns.map((turn) => turn.phase)).toEqual(['idle', 'spinning', 'countdown', 'playing'])
  })

  it('ignores "Siguiente canción" while a countdown is already running', async () => {
    const { game, clock } = setup()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    const firstTurn = pressNextSong(game)
    await settle()
    clock.advance(3000)
    await settle()
    pressNextSong(game)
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

    const turnFinished = pressNextSong(game)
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
    const offlineTurn = pressNextSong(game)
    await clock.run(6000)
    await offlineTurn
    transport.respond(BOHEMIAN_RHAPSODY_SEARCH, itunesBohemianRhapsody)

    pressNextSong(game)

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })
})

describe('Difficulty', () => {
  it.each([
    [0, { id: 'exact-year', label: 'Año exacto' }],
    [0.2, { id: 'year-within-3', label: 'Año ±3' }],
    [0.4, { id: 'title', label: 'Título' }],
    [0.6, { id: 'decade', label: 'Década' }],
    [0.99, { id: 'artist', label: 'Artista' }],
  ])('lands the Roulette on the Experts Category the random source picks (%s)', async (randomValue, category) => {
    const { game, preferences, snapshot } = setup(fixedRandom(randomValue))
    preferences.setDifficulty('experts')

    game.start(snapshot())

    expect(game.turn).toEqual({ phase: 'spinning', category })
  })

  it('keeps spinning over the Difficulty the Game started with when the Difficulty changes during the Game', async () => {
    const { game, clock, preferences, snapshot } = setup()
    const turnStarted = game.start(snapshot())
    await settle()

    preferences.setDifficulty('experts')
    await clock.run(6000)
    await turnStarted
    const categoryAfterChange = game.turn.phase === 'playing' ? game.turn.category : undefined
    game.reveal()
    game.nextSong()

    expect(categoryAfterChange).toEqual(BEFORE_2000)
    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('spins over the new Difficulty in the next Game', async () => {
    const { game, clock, preferences, snapshot } = setup()
    await startPlaying(game, clock)
    preferences.setDifficulty('experts')
    game.leave()

    game.start(snapshot())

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
  it('keeps the "linked" choice the Game started with while it lasts', async () => {
    const { game, clock, preferences, snapshot } = setup()
    preferences.setLinked(true)
    const turnStarted = game.start(snapshot())
    await clock.run(6000)
    await turnStarted

    preferences.setLinked(false)

    expect(game.settings?.linked).toBe(true)
  })

  it('has no settings once the Game is left', async () => {
    const { game, clock, snapshot } = setup()
    const turnStarted = game.start(snapshot())
    await clock.run(6000)
    await turnStarted

    game.leave()

    expect(game.settings).toBeUndefined()
  })
})

describe('Draw order', () => {
  it('reports the Deck as exhausted on "Siguiente canción" from the Card after the last Song without spinning', async () => {
    const { game, clock } = setupSmallDeck()
    await drawTitles(game, clock, 4)
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    await pressNextSong(game)

    expect(turns.map((turn) => turn.phase)).toEqual(['revealed', 'exhausted'])
  })

  it('reports the Deck as exhausted on "Siguiente canción" from the home screen after a reload', async () => {
    const firstSession = setupSmallDeck()
    await drawTitles(firstSession.game, firstSession.clock, 4)
    const { game } = setupSmallDeck(firstSession.storage)

    await pressNextSong(game)

    expect(game.turn).toEqual({ phase: 'exhausted' })
  })

  it('spins the Roulette without going back home on "Barajar de nuevo" from the exhausted screen', async () => {
    const { game, clock } = setupSmallDeck()
    await drawTitles(game, clock, 4)
    await pressNextSong(game)
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    game.reshuffle()

    expect(turns.map((turn) => turn.phase)).toEqual(['exhausted', 'spinning'])
  })

  it('plays a fresh draw order of every Song after "Barajar de nuevo" from the exhausted screen', async () => {
    const { game, clock } = setupSmallDeck()
    await drawTitles(game, clock, 4)
    await pressNextSong(game)

    const turnStarted = game.reshuffle()
    await clock.run(6000)
    await turnStarted
    game.reveal()
    const firstTitle = game.turn.phase === 'revealed' ? game.turn.card.title : undefined

    expect([firstTitle, ...(await drawTitles(game, clock, 3))].sort()).toEqual(SMALL_DECK_TITLES)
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
    await pressNextSong(game)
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
    await pressNextSong(game)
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
    const turnStarted = pressNextSong(game)
    await clock.run(6000)
    await turnStarted
    if (game.turn.phase === 'exhausted') return titles
    game.reveal()
    titles.push(game.turn.phase === 'revealed' ? game.turn.card.title : undefined)
  }
}

describe('Imported Deck', () => {
  it('goes back home to draw the imported Songs when a Deck is imported from the exhausted screen', async () => {
    const { game, clock } = setupWithIncludedDeckAB()
    await drawUntilExhausted(game, clock)

    game.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect(game.turn).toEqual({ phase: 'idle' })
    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song C', 'Song D'])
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
  it('does not start a turn when the selection allows no Song', async () => {
    const { game } = setupThreeDecks()
    for (const { id } of game.decks) game.setDeckSelected(id, false)

    await pressNextSong(game)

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
  it('does not start a turn when the filter allows no Song', async () => {
    const { game } = setupDecadeDecks()
    game.setDeckSelected('oldies', false)
    game.setDecadeAllowed(1970, false)
    game.setDecadeAllowed(1980, false)

    await pressNextSong(game)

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
    await pressNextSong(game)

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
    const offlineTurn = pressNextSong(game)
    await clock.run(6000)
    await offlineTurn

    game.leave()

    expect(game.turn).toEqual({ phase: 'idle' })
  })

  it('goes back home while the Roulette spins and never moves on with the cancelled Turn', async () => {
    const { game, clock } = setup()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))
    const cancelledTurn = pressNextSong(game)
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
    const cancelledTurn = pressNextSong(game)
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
    const cancelledTurn = pressNextSong(game)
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
    pressNextSong(game)
    await settle()
    clock.advance(elapsedBeforeLeaving)
    await settle()
    game.leave()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    const newTurn = pressNextSong(game)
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
    const cancelledTurn = pressNextSong(game)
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
