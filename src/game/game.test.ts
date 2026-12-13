import { describe, expect, it } from 'vitest'
import type { IncludedDeck } from './deck'
import { createDrawPile, type DrawPile } from './draw-pile'
import { FakeClock, FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck } from './fakes'
import itunesBohemianRhapsody from './fixtures/itunes-search-queen-bohemian-rhapsody.json'
import { startGame, type Game, type Turn } from './game'
import { snapshotSettings } from './game-settings'
import type { RandomSource } from './dependencies'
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

function queenTransport() {
  const transport = new FakeTransport()
  transport.respond(BOHEMIAN_RHAPSODY_SEARCH, itunesBohemianRhapsody)
  return transport
}

function setupPhone(
  includedDecks: IncludedDeck[],
  transport: FakeTransport,
  random: RandomSource,
  storage = new InMemoryStorage(),
) {
  const clock = new FakeClock()
  const dependencies = { includedDecks, transport, storage, random, clock }
  const drawPile = createDrawPile(dependencies)
  const preferences = createPreferences({ storage })
  const start = (): Game => {
    const game = startGame(snapshotSettings(preferences, drawPile), drawPile, dependencies)
    if (game === undefined) throw new Error('No Game was started')
    return game
  }
  return { drawPile, preferences, clock, storage, transport, start }
}

function setup(random = fixedRandom(0), transport = queenTransport()) {
  return setupPhone(singleIncludedDeck(QUEEN_DECK_CSV), transport, random)
}

async function playTurn(game: Game, clock: FakeClock) {
  if (game.turn.phase === 'revealed' || game.turn.phase === 'offline') void game.nextSong()
  await clock.run(6000)
}

describe('Game', () => {
  it('spins the Roulette as soon as it starts and lands on a Beginners Category', async () => {
    const { start, clock } = setup()

    const game = start()
    await settle()
    clock.advance(2999)
    await settle()

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('counts down without revealing the Song once the 3-second spin ends, keeping the Category', async () => {
    const { start, clock } = setup()

    const game = start()
    await settle()
    clock.advance(3000)
    await settle()
    clock.advance(2999)
    await settle()

    expect(game.turn).toEqual({ phase: 'countdown', category: BEFORE_2000 })
  })

  it('plays the Snippet of a Song found on iTunes once the spin and the 3-second countdown end', async () => {
    const { start, clock } = setup()

    const game = start()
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
    const { start } = setup(fixedRandom(randomValue))

    const game = start()

    expect(game.turn).toEqual({ phase: 'spinning', category })
  })

  it('may land on the same Category in consecutive turns', async () => {
    const { start, clock } = setup()
    const game = start()
    await playTurn(game, clock)
    game.reveal()

    game.nextSong()

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('pauses the Snippet on "Parar", keeping the Category', async () => {
    const { start, clock } = setup()
    const game = start()
    await playTurn(game, clock)

    game.pause()

    expect(game.turn).toMatchObject({ phase: 'playing', category: BEFORE_2000, playback: 'paused', take: 1 })
  })

  it('resumes the paused Snippet from the same position on "Seguir", keeping the Category', async () => {
    const { start, clock } = setup()
    const game = start()
    await playTurn(game, clock)
    game.pause()

    game.resume()

    expect(game.turn).toMatchObject({ phase: 'playing', category: BEFORE_2000, playback: 'running', take: 1 })
  })

  it('stays on the playing screen when the Snippet ends on its own', async () => {
    const { start, clock } = setup()
    const game = start()
    await playTurn(game, clock)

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
    const { start, clock } = setup()
    const game = start()
    await playTurn(game, clock)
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
    const { start, clock } = setup()
    const game = start()
    await playTurn(game, clock)

    game.reveal()

    expect(game.turn).toEqual({
      phase: 'revealed',
      category: BEFORE_2000,
      card: { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' },
    })
  })

  it('spins the Roulette again from the Card on "Siguiente canción"', async () => {
    const { start, clock } = setup()
    const game = start()
    await playTurn(game, clock)
    game.reveal()

    game.nextSong()

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('ignores "Siguiente canción" while the Roulette is spinning', async () => {
    const { start, clock } = setup()
    const game = start()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    game.nextSong()
    await clock.run(6000)

    expect(turns.map((turn) => turn.phase)).toEqual(['spinning', 'countdown', 'playing'])
  })

  it('ignores "Siguiente canción" while a countdown is already running', async () => {
    const { start, clock } = setup()
    const game = start()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))
    await settle()
    clock.advance(3000)
    await settle()

    game.nextSong()
    await clock.run(3000)

    expect(turns.map((turn) => turn.phase)).toEqual(['spinning', 'countdown', 'playing'])
  })

  it('shows the no-connection state when no provider can be reached', async () => {
    const { start, clock } = setup(fixedRandom(0), new FakeTransport())

    const game = start()
    await clock.run(6000)

    expect(game.turn).toEqual({ phase: 'offline' })
  })

  it('spins the Roulette again on "Reintentar" from the no-connection state', async () => {
    const { start, clock, transport } = setup(fixedRandom(0), new FakeTransport())
    const game = start()
    await clock.run(6000)
    transport.respond(BOHEMIAN_RHAPSODY_SEARCH, itunesBohemianRhapsody)

    game.nextSong()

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
    const { start, preferences } = setup(fixedRandom(randomValue))
    preferences.setDifficulty('experts')

    const game = start()

    expect(game.turn).toEqual({ phase: 'spinning', category })
  })

  it('keeps spinning over the Difficulty the Game started with when the Difficulty changes during the Game', async () => {
    const { start, clock, preferences } = setup()
    const game = start()
    await settle()

    preferences.setDifficulty('experts')
    await clock.run(6000)
    const categoryAfterChange = game.turn.phase === 'playing' ? game.turn.category : undefined
    game.reveal()
    game.nextSong()

    expect(categoryAfterChange).toEqual(BEFORE_2000)
    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('spins over the new Difficulty in the next Game', async () => {
    const { start, clock, preferences } = setup()
    const game = start()
    await playTurn(game, clock)
    preferences.setDifficulty('experts')
    game.leave()

    const nextGame = start()

    expect(nextGame.turn).toEqual({ phase: 'spinning', category: { id: 'exact-year', label: 'Año exacto' } })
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
  return setupPhone(singleIncludedDeck(SMALL_DECK_CSV), smallDeckTransport(), random, storage)
}

async function drawTitle(game: Game, clock: FakeClock): Promise<string | undefined> {
  await playTurn(game, clock)
  game.reveal()
  return game.turn.phase === 'revealed' ? game.turn.card.title : undefined
}

async function drawTitles(game: Game, clock: FakeClock, count: number): Promise<(string | undefined)[]> {
  const titles = []
  for (let drawn = 0; drawn < count; drawn++) titles.push(await drawTitle(game, clock))
  return titles
}

async function drawUntilExhausted(game: Game, clock: FakeClock): Promise<(string | undefined)[]> {
  const titles = []
  for (;;) {
    await playTurn(game, clock)
    if (game.turn.phase === 'exhausted') return titles
    game.reveal()
    titles.push(game.turn.phase === 'revealed' ? game.turn.card.title : undefined)
  }
}

describe('Linking', () => {
  it('starts a Linked Game in its lobby, before its first Turn', () => {
    const { start, preferences } = setup()
    preferences.setLinked(true)

    const game = start()

    expect(game.turn).toEqual({ phase: 'lobby' })
  })

  it('spins the Roulette of a Linked Game on "Siguiente canción" from its lobby', () => {
    const { start, preferences } = setup()
    preferences.setLinked(true)
    const game = start()

    game.nextSong()

    expect(game.turn).toEqual({ phase: 'spinning', category: BEFORE_2000 })
  })

  it('keeps the "linked" choice the Game started with while it lasts', async () => {
    const { start, preferences } = setup()
    preferences.setLinked(true)
    const game = start()

    preferences.setLinked(false)

    expect(game.settings.linked).toBe(true)
  })
})

describe('Draw order', () => {
  it('reports the Draw pile as exhausted on "Siguiente canción" from the Card after the last Song without spinning', async () => {
    const { start, clock } = setupSmallDeck()
    const game = start()
    await drawTitles(game, clock, 4)
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    await game.nextSong()

    expect(turns.map((turn) => turn.phase)).toEqual(['revealed', 'exhausted'])
  })

  it('starts a new Game on the exhausted screen after a reload once every Song was drawn', async () => {
    const firstSession = setupSmallDeck()
    await drawTitles(firstSession.start(), firstSession.clock, 4)
    const { start } = setupSmallDeck(firstSession.storage)

    const game = start()

    expect(game.turn).toEqual({ phase: 'exhausted' })
  })

  it('spins the Roulette of the same Game on "Barajar de nuevo" from the exhausted screen', async () => {
    const { start, clock } = setupSmallDeck()
    const game = start()
    await drawTitles(game, clock, 4)
    await game.nextSong()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))

    game.reshuffle()

    expect(turns.map((turn) => turn.phase)).toEqual(['exhausted', 'spinning'])
  })

  it('plays a fresh draw order of every Song after "Barajar de nuevo" from the exhausted screen', async () => {
    const { start, clock } = setupSmallDeck()
    const game = start()
    await drawTitles(game, clock, 4)
    await game.nextSong()

    game.reshuffle()
    await clock.run(6000)
    game.reveal()
    const firstTitle = game.turn.phase === 'revealed' ? game.turn.card.title : undefined

    expect([firstTitle, ...(await drawTitles(game, clock, 3))].sort()).toEqual(SMALL_DECK_TITLES)
  })
})

function setupDeck(deckCsv: string, transport = smallDeckTransport()) {
  const phone = setupPhone([], transport, seededRandom(42))
  phone.drawPile.importDeck(deckCsv, 'deck.csv')
  return { ...phone, game: phone.start() }
}

describe('Deck parsing', () => {
  it('rejects a row without a valid Spotify track link and still loads the rest of the Deck', async () => {
    const { drawPile, game, clock } = setupDeck(`type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://example.com/not-spotify,Broken Song,1970,Broken Artist
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B`)

    expect(drawPile.state.rejectedRows).toEqual([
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
      const { drawPile, game, clock } = setupDeck(`type,url,top,center,bottom
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Broken Song,${year},Artist C
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A`)

      expect(drawPile.state.rejectedRows).toEqual([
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
    const { drawPile, game, clock } = setupDeck(`type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA?si=1a2b3c4d5e6f,Song A,1961,Artist A
song,https://open.spotify.com/intl-es/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B
song,spotify:track:CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C
song,https://open.spotify.com/album/DDDDDDDDDDDDDDDDDDDDDD,Song D,1994,Artist D
song,open.spotify.com/track/DDDDDDDDDDDDDDDDDDDDDD,Song D,1994,Artist D`)

    expect(drawPile.state.rejectedRows.map(({ line, reason }) => ({ line, reason }))).toEqual([
      { line: 5, reason: 'invalid-spotify-link' },
    ])
    expect([...(await drawTitles(game, clock, 4))].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('accepts a www Spotify track link', async () => {
    const { drawPile, game, clock } = setupDeck(`type,url,top,center,bottom
song,http://www.open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A`)

    expect(drawPile.state.rejectedRows).toEqual([])
    expect(await drawTitles(game, clock, 1)).toEqual(['Song A'])
  })

  it('accepts a row without a Spotify link', async () => {
    const { drawPile, game, clock } = setupDeck(`type,url,top,center,bottom
song,,Song A,1961,Artist A
song,  ,Song B,1972,Artist B`)

    expect(drawPile.state.rejectedRows).toEqual([])
    expect([...(await drawTitles(game, clock, 2))].sort()).toEqual(['Song A', 'Song B'])
  })

  it('rejects a row repeating the artist and title of an earlier row, ignoring case, accents and extra whitespace', async () => {
    const { drawPile, game, clock } = setupDeck(`type,url,top,center,bottom
song,,Song A,1961,Artist A
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,  sóng   a ,1961,ARTIST  Á`)

    expect(drawPile.state.rejectedRows.map(({ line, reason }) => ({ line, reason }))).toEqual([
      { line: 3, reason: 'duplicate-song' },
    ])
    expect(await drawTitles(game, clock, 1)).toEqual(['Song A'])
    await game.nextSong()
    expect(game.turn).toEqual({ phase: 'exhausted' })
  })

  it('accepts rows sharing a Spotify link when their artist and title differ', async () => {
    const { drawPile, game, clock } = setupDeck(`type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA?si=abc,Song B,1972,Artist B`)

    expect(drawPile.state.rejectedRows).toEqual([])
    expect([...(await drawTitles(game, clock, 2))].sort()).toEqual(['Song A', 'Song B'])
  })

  it('ignores rows whose type is not song and blank lines without rejecting them', async () => {
    const { drawPile, game, clock } = setupDeck(`type,url,top,center,bottom
title,,Temazo,,
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A

back,not a link,,abc,
`)

    expect(drawPile.state.rejectedRows).toEqual([])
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
    const { drawPile, game, clock } = setupDeck(
      `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,"Hello, ""Goodbye""",1967,"Lennon, McCartney"`,
      transport,
    )

    await playTurn(game, clock)
    game.reveal()

    expect(drawPile.state.rejectedRows).toEqual([])
    expect(game.turn).toMatchObject({
      phase: 'revealed',
      card: { artist: 'Lennon, McCartney', year: 1967, title: 'Hello, "Goodbye"' },
    })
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
  return setupPhone(THREE_INCLUDED_DECKS, smallDeckTransport(), random, storage)
}

function startIn(drawPile: DrawPile, random: RandomSource = fixedRandom(0)) {
  const preferences = createPreferences({ storage: new InMemoryStorage() })
  return startGame(snapshotSettings(preferences, drawPile), drawPile, { random, clock: new FakeClock() })
}

describe('Included Decks', () => {
  it('starts no Game when the selection allows no Song', () => {
    const { drawPile } = setupThreeDecks()
    for (const { id } of drawPile.state.decks) drawPile.setDeckSelected(id, false)

    expect(startIn(drawPile)).toBeUndefined()
  })

  it('keeps drawing from the Decks selected when the Game started after the selection changes', async () => {
    const { drawPile, start, clock } = setupThreeDecks()
    drawPile.setDeckSelected('pop', false)
    drawPile.setDeckSelected('rock', false)
    const game = start()

    drawPile.setDeckSelected('latin', false)
    drawPile.setDeckSelected('pop', true)

    expect(await drawUntilExhausted(game, clock)).toEqual(['Song D'])
  })
})

const decadeDeckCsvOf = (...songs: [string, number][]) =>
  ['type,url,top,center,bottom', ...songs.map(([letter, year]) => `song,,Song ${letter},${year},Artist ${letter}`)].join('\n')

const DECADE_DECKS = [
  { id: 'oldies', name: 'Oldies', csv: decadeDeckCsvOf(['A', 1961], ['B', 1972]) },
  { id: 'modern', name: 'Modern', csv: decadeDeckCsvOf(['B', 1972], ['C', 1983], ['D', 1989]) },
]

function setupDecadeDecks(storage = new InMemoryStorage(), random = seededRandom(42)) {
  return setupPhone(DECADE_DECKS, smallDeckTransport(), random, storage)
}

describe('Decade filter', () => {
  it('starts no Game when the filter allows no Song', () => {
    const { drawPile } = setupDecadeDecks()
    drawPile.setDeckSelected('oldies', false)
    drawPile.setDecadeAllowed(1970, false)
    drawPile.setDecadeAllowed(1980, false)

    expect(startIn(drawPile)).toBeUndefined()
  })

  it('keeps drawing from the decades allowed when the Game started after the filter changes', async () => {
    const { drawPile, start, clock } = setupDecadeDecks()
    drawPile.setDecadeAllowed(1960, false)
    drawPile.setDecadeAllowed(1970, false)
    const game = start()

    drawPile.setDecadeAllowed(1980, false)
    drawPile.setDecadeAllowed(1960, true)

    expect((await drawUntilExhausted(game, clock)).sort()).toEqual(['Song C', 'Song D'])
  })
})

describe('Leaving a Game', () => {
  it('never moves on with a Turn left while the Roulette spins', async () => {
    const { start, clock } = setup()
    const game = start()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))
    await settle()

    game.leave()
    await clock.run(6000)

    expect(turns.map((turn) => turn.phase)).toEqual(['spinning'])
  })

  it("never plays the Snippet of a Turn left during the countdown", async () => {
    const { start, clock } = setup()
    const game = start()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))
    await settle()
    clock.advance(3000)
    await settle()

    game.leave()
    await clock.run(6000)

    expect(turns.map((turn) => turn.phase)).toEqual(['spinning', 'countdown'])
  })

  it('never shows the no-connection screen for a Turn left during the countdown', async () => {
    const { start, clock } = setup(fixedRandom(0), new FakeTransport())
    const game = start()
    await settle()
    clock.advance(3000)
    await settle()

    game.leave()
    await clock.run(6000)

    expect(game.turn).toEqual({ phase: 'countdown', category: BEFORE_2000 })
  })

  it.each([
    ['the Roulette spins', 0],
    ['the countdown runs', 3000],
  ])('starts a clean Turn in a new Game right after leaving while %s', async (_, elapsedBeforeLeaving) => {
    const { start, clock } = setup()
    const leftGame = start()
    await settle()
    clock.advance(elapsedBeforeLeaving)
    await settle()
    leftGame.leave()

    const game = start()
    const turns: Turn[] = []
    game.subscribe((turn) => turns.push(turn))
    await clock.run(6000)

    expect(turns).toEqual([
      { phase: 'spinning', category: BEFORE_2000 },
      { phase: 'countdown', category: BEFORE_2000 },
      { phase: 'playing', category: BEFORE_2000, snippetUrl: BOHEMIAN_RHAPSODY_SNIPPET, playback: 'running', take: 1 },
    ])
  })

  it.each([
    ['the Roulette spins', 0],
    ['the countdown runs', 3000],
  ])('draws the Song of a Turn left while %s in a later Game', async (_, elapsedBeforeLeaving) => {
    const { start, clock } = setupSmallDeck()
    const leftGame = start()
    await settle()
    clock.advance(elapsedBeforeLeaving)
    await settle()
    leftGame.leave()
    await clock.run(6000)

    const titles = await drawUntilExhausted(start(), clock)

    expect([...titles].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('returns a Song to the Draw pile when its Card was not revealed before leaving', async () => {
    const { start, clock } = setupSmallDeck()
    const leftGame = start()
    await playTurn(leftGame, clock)
    leftGame.leave()

    const titles = await drawUntilExhausted(start(), clock)

    expect([...titles].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('never draws a Song revealed in one Game in the next, continuing the draw order', async () => {
    const { start, clock } = setupSmallDeck()
    const leftGame = start()
    const titlesBeforeLeaving = await drawTitles(leftGame, clock, 2)
    leftGame.leave()

    const titlesAfterLeaving = await drawUntilExhausted(start(), clock)

    expect(titlesAfterLeaving).toHaveLength(2)
    expect([...titlesBeforeLeaving, ...titlesAfterLeaving].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('starts the next Game with the Song prepared at the end of the last one, without looking it up again', async () => {
    const { start, clock, transport } = setupSmallDeck()
    const leftGame = start()
    await drawTitles(leftGame, clock, 1)
    await settle()
    leftGame.leave()
    const requestsBeforeNextGame = transport.requests.length

    await playTurn(start(), clock)

    expect(transport.requests).toHaveLength(requestsBeforeNextGame)
  })
})
