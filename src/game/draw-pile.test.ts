import { describe, expect, it } from 'vitest'
import type { IncludedDeck } from './deck'
import { createDrawPile, IMPORTED_DECK_ID, type DrawPile, type DrawPileState } from './draw-pile'
import { FakeTransport, InMemoryStorage, fixedRandom, singleIncludedDeck } from './fakes'

const SMALL_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C
song,https://open.spotify.com/track/DDDDDDDDDDDDDDDDDDDDDD,Song D,1994,Artist D`

const SMALL_DECK_TITLES = ['Song A', 'Song B', 'Song C', 'Song D']

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const itunesSearch = (letter: string) =>
  `https://itunes.apple.com/search?${new URLSearchParams({ term: `Artist ${letter} Song ${letter}`, country: 'ES', entity: 'song', limit: '10' })}`

const deezerSearch = (letter: string) =>
  `https://api.deezer.com/search?${new URLSearchParams({ q: `Artist ${letter} Song ${letter}`, limit: '10', output: 'jsonp' })}`

const snippetOf = (letter: string) => `https://snippets.example/${letter}.m4a`

function respondFound(transport: FakeTransport, letter: string) {
  const track = {
    trackId: letter.charCodeAt(0),
    artistName: `Artist ${letter}`,
    trackName: `Song ${letter}`,
    collectionName: `Album ${letter}`,
    releaseDate: '1990-01-01T12:00:00Z',
    previewUrl: snippetOf(letter),
  }
  transport.respond(itunesSearch(letter), { results: [track] })
  transport.respond(`https://itunes.apple.com/lookup?id=${track.trackId}&country=ES`, { results: [track] })
}

function respondSilent(transport: FakeTransport, letter: string) {
  transport.respond(itunesSearch(letter), { results: [] })
  transport.respond(deezerSearch(letter), { data: [] })
}

function smallDeckTransport() {
  const transport = new FakeTransport()
  for (const letter of ['A', 'B', 'C', 'D']) respondFound(transport, letter)
  return transport
}

function seededRandom(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

function setupDrawPile(
  includedDecks: IncludedDeck[],
  storage = new InMemoryStorage(),
  random = seededRandom(42),
  transport = smallDeckTransport(),
) {
  const drawPile = createDrawPile({ includedDecks, transport, storage, random })
  return { drawPile, storage, transport }
}

function setupSmallDeck(storage = new InMemoryStorage(), random = seededRandom(42)) {
  return setupDrawPile(singleIncludedDeck(SMALL_DECK_CSV), storage, random)
}

async function drawTitle(drawPile: DrawPile): Promise<string | undefined> {
  const next = await drawPile.takeNext()
  if (next?.kind !== 'song') return undefined
  drawPile.markDrawn(next.song.id)
  drawPile.prepareNext()
  return next.song.title
}

async function drawTitles(drawPile: DrawPile, count: number): Promise<(string | undefined)[]> {
  const titles = []
  for (let drawn = 0; drawn < count; drawn++) titles.push(await drawTitle(drawPile))
  return titles
}

async function drawUntilExhausted(drawPile: DrawPile): Promise<string[]> {
  const titles = []
  for (;;) {
    const next = await drawPile.takeNext()
    if (next?.kind !== 'song') return titles
    drawPile.markDrawn(next.song.id)
    drawPile.prepareNext()
    titles.push(next.song.title)
  }
}

describe('Draw order', () => {
  it('draws every Song of the Deck exactly once', async () => {
    const { drawPile } = setupSmallDeck()

    const titles = await drawTitles(drawPile, 4)

    expect([...titles].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('continues the same draw order after the app is reloaded', async () => {
    const firstSession = setupSmallDeck()
    const titlesBeforeReload = await drawTitles(firstSession.drawPile, 2)
    const reloaded = setupSmallDeck(firstSession.storage, seededRandom(7))

    const titlesAfterReload = await drawTitles(reloaded.drawPile, 2)

    expect([...titlesBeforeReload, ...titlesAfterReload].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('reports the Draw pile as exhausted after the last Song, also after a reload', async () => {
    const firstSession = setupSmallDeck()
    await drawTitles(firstSession.drawPile, 4)
    const { drawPile } = setupSmallDeck(firstSession.storage)

    expect(firstSession.drawPile.hasNextSong()).toBe(false)
    expect(drawPile.hasNextSong()).toBe(false)
    expect(await drawPile.takeNext()).toEqual({ kind: 'exhausted' })
  })

  it('creates a fresh draw order of every Song on "Barajar de nuevo" mid-Deck', async () => {
    const firstSession = setupSmallDeck()
    await drawTitles(firstSession.drawPile, 3)
    const { drawPile } = setupSmallDeck(firstSession.storage)

    drawPile.reshuffle()

    expect([...(await drawTitles(drawPile, 4))].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('starts the draw order over only when reshuffled', async () => {
    const firstSession = setupSmallDeck()
    await drawUntilExhausted(firstSession.drawPile)
    firstSession.drawPile.setDeckSelected('deck', false)
    firstSession.drawPile.setDeckSelected('deck', true)
    firstSession.drawPile.setDecadeAllowed(1960, false)
    firstSession.drawPile.setDecadeAllowed(1960, true)
    firstSession.drawPile.importDeck(SMALL_DECK_CSV, 'copy.csv')
    firstSession.drawPile.removeImportedDeck()
    const { drawPile } = setupSmallDeck(firstSession.storage)
    const titlesBeforeReshuffle = await drawUntilExhausted(drawPile)

    drawPile.reshuffle()

    expect(titlesBeforeReshuffle).toEqual([])
    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('ignores draw order entries for Songs no longer in the Deck', async () => {
    const firstSession = setupSmallDeck()
    const { drawPile } = setupDrawPile(
      singleIncludedDeck(`type,url,top,center,bottom
song,,Song B,1972,Artist B`),
      firstSession.storage,
      seededRandom(7),
    )

    expect(await drawUntilExhausted(drawPile)).toEqual(['Song B'])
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
    const titlesBeforeReload = await drawTitles(firstSession.drawPile, 2)
    const reloaded = setupSmallDeck(storage, seededRandom(7))

    const titlesAfterReload = await drawUntilExhausted(reloaded.drawPile)

    expect(firstSession.drawPile.state.silentSongs).toEqual([])
    expect([...titlesBeforeReload, ...titlesAfterReload].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('shuffles a fresh draw order when the stored one is unreadable', async () => {
    const storage = new InMemoryStorage()
    storage.set('temazo.songDrawOrder', '{not json')
    const { drawPile } = setupSmallDeck(storage)

    expect([...(await drawTitles(drawPile, 4))].sort()).toEqual(SMALL_DECK_TITLES)
  })
})

describe('Stored Draw pile', () => {
  const idOf = (letter: string) => JSON.stringify([`artist ${letter.toLowerCase()}`, `song ${letter.toLowerCase()}`])

  it('reads the draw order, imported Deck, Silent Songs, deselected Decks and disallowed decades stored before', async () => {
    const storage = new InMemoryStorage()
    storage.set(
      'temazo.songDrawOrder',
      JSON.stringify({ deck: ['A', 'B', 'C', 'D'].map(idOf), remaining: ['C', 'D', 'B', 'A'].map(idOf) }),
    )
    storage.set(
      'temazo.importedDeck',
      JSON.stringify({ name: 'Mis temazos', csv: 'type,url,top,center,bottom\nsong,,Song E,2005,Artist E' }),
    )
    storage.set('temazo.silentSongIds', JSON.stringify([idOf('C')]))
    storage.set('temazo.deselectedDeckIds', JSON.stringify([IMPORTED_DECK_ID]))
    storage.set('temazo.disallowedDecades', JSON.stringify([1960]))

    const { drawPile } = setupSmallDeck(storage)

    expect(drawPile.state).toEqual({
      decks: [
        { id: 'deck', name: 'Mazo', selected: true, songCount: 4 },
        { id: IMPORTED_DECK_ID, name: 'Mis temazos', selected: false, songCount: 1 },
      ],
      decades: [
        { decade: 1960, allowed: false },
        { decade: 1970, allowed: true },
        { decade: 1980, allowed: true },
        { decade: 1990, allowed: true },
        { decade: 2000, allowed: true },
      ],
      songCount: 3,
      silentSongs: [{ artist: 'Artist C', title: 'Song C', year: 1983 }],
      rejectedRows: [],
    })
    expect(await drawUntilExhausted(drawPile)).toEqual(['Song D', 'Song B'])
  })
})

describe('Subscribers', () => {
  function subscribed() {
    const { drawPile } = setupSmallDeck()
    const states: DrawPileState[] = []
    const unsubscribe = drawPile.subscribe((state) => states.push(state))
    return { drawPile, states, unsubscribe }
  }

  it('receive the current Decks, decades, Song count, Silent Songs and rejected rows on subscribe', () => {
    const { states } = subscribed()

    expect(states).toEqual([
      {
        decks: [{ id: 'deck', name: 'Mazo', selected: true, songCount: 4 }],
        decades: [1960, 1970, 1980, 1990].map((decade) => ({ decade, allowed: true })),
        songCount: 4,
        silentSongs: [],
        rejectedRows: [],
      },
    ])
  })

  it('are notified when a Deck is deselected', () => {
    const { drawPile, states } = subscribed()

    drawPile.setDeckSelected('deck', false)

    expect(states.at(-1)).toMatchObject({ decks: [{ id: 'deck', selected: false }], songCount: 0 })
  })

  it('are notified when a decade is disallowed', () => {
    const { drawPile, states } = subscribed()

    drawPile.setDecadeAllowed(1970, false)

    expect(states.at(-1)).toMatchObject({ decades: [{ allowed: true }, { allowed: false }, {}, {}], songCount: 3 })
  })

  it('are notified when a Deck is imported and when it is removed', () => {
    const { drawPile, states } = subscribed()

    drawPile.importDeck('type,url,top,center,bottom\nsong,,Song E,2005,Artist E\nsong,,Song F,20x5,Artist F', 'e.csv')
    const afterImport = states.at(-1)
    drawPile.removeImportedDeck()

    expect(afterImport).toMatchObject({
      decks: [{ id: 'deck' }, { id: IMPORTED_DECK_ID, name: 'e', selected: true, songCount: 1 }],
      songCount: 5,
      rejectedRows: [{ line: 3, reason: 'invalid-year' }],
    })
    expect(states.at(-1)).toMatchObject({ decks: [{ id: 'deck' }], songCount: 4, rejectedRows: [] })
  })

  it('are notified when a Silent Song is found', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondFound(transport, 'B')
    const { drawPile } = setupDrawPile(singleIncludedDeck(SMALL_DECK_CSV), new InMemoryStorage(), fixedRandom(0), transport)
    const states: DrawPileState[] = []
    drawPile.subscribe((state) => states.push(state))

    await settle()

    expect(states.at(-1)?.silentSongs).toEqual([{ artist: 'Artist A', title: 'Song A', year: 1961 }])
  })

  it('are no longer notified once they unsubscribe', () => {
    const { drawPile, states, unsubscribe } = subscribed()

    unsubscribe()
    drawPile.setDeckSelected('deck', false)

    expect(states).toHaveLength(1)
  })
})

const INCLUDED_DECK_AB_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B`

const IMPORTED_DECK_CD_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C
song,https://open.spotify.com/track/DDDDDDDDDDDDDDDDDDDDDD,Song D,1994,Artist D`

function setupWithIncludedDeckAB(storage = new InMemoryStorage(), random = seededRandom(42)) {
  return setupDrawPile(singleIncludedDeck(INCLUDED_DECK_AB_CSV), storage, random)
}

describe('Imported Deck', () => {
  it('adds the imported CSV as one more Deck named after its file, selected alongside the Included Decks', () => {
    const { drawPile } = setupWithIncludedDeckAB()

    drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'Mis temazos.csv')

    expect(drawPile.state.decks).toEqual([
      { id: 'deck', name: 'Mazo', selected: true, songCount: 2 },
      { id: IMPORTED_DECK_ID, name: 'Mis temazos', selected: true, songCount: 2 },
    ])
    expect(drawPile.state.songCount).toBe(4)
  })

  it('draws from the Included Decks and the imported Deck together', async () => {
    const { drawPile } = setupWithIncludedDeckAB()

    drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song A', 'Song B', 'Song C', 'Song D'])
  })

  it('keeps the selection of the Included Decks when a CSV is imported', async () => {
    const { drawPile } = setupWithIncludedDeckAB()
    drawPile.setDeckSelected('deck', false)

    drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect(drawPile.state.decks.map(({ selected }) => selected)).toEqual([false, true])
    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song C', 'Song D'])
  })

  it('keeps the imported Deck and its selection after the app is reloaded', async () => {
    const firstSession = setupWithIncludedDeckAB()
    firstSession.drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')
    firstSession.drawPile.setDeckSelected('deck', false)
    const firstTitle = await drawTitle(firstSession.drawPile)
    const { drawPile } = setupWithIncludedDeckAB(firstSession.storage)

    const titlesAfterReload = await drawUntilExhausted(drawPile)

    expect(drawPile.state.decks).toEqual([
      { id: 'deck', name: 'Mazo', selected: false, songCount: 2 },
      { id: IMPORTED_DECK_ID, name: 'cd', selected: true, songCount: 2 },
    ])
    expect([firstTitle, ...titlesAfterReload].sort()).toEqual(['Song C', 'Song D'])
  })

  it('stops drawing the imported Deck once it is deselected, also after the app is reloaded', async () => {
    const firstSession = setupWithIncludedDeckAB()
    firstSession.drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    firstSession.drawPile.setDeckSelected(IMPORTED_DECK_ID, false)
    const { drawPile } = setupWithIncludedDeckAB(firstSession.storage)

    expect(drawPile.state.decks.map(({ selected }) => selected)).toEqual([true, false])
    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song A', 'Song B'])
  })

  it('applies the Decade filter to the imported Deck as to any other', async () => {
    const { drawPile } = setupWithIncludedDeckAB()
    drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    drawPile.setDecadeAllowed(1960, false)
    drawPile.setDecadeAllowed(1980, false)

    expect(drawPile.state.songCount).toBe(2)
    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song B', 'Song D'])
  })

  it('selects a newly imported Deck even when the previous one was deselected', () => {
    const { drawPile } = setupWithIncludedDeckAB()
    drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')
    drawPile.setDeckSelected(IMPORTED_DECK_ID, false)

    drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'otra vez.csv')

    expect(drawPile.state.decks).toEqual([
      { id: 'deck', name: 'Mazo', selected: true, songCount: 2 },
      { id: IMPORTED_DECK_ID, name: 'otra vez', selected: true, songCount: 2 },
    ])
  })

  it('reports the rejected rows of the imported CSV, also after the app is reloaded', () => {
    const { drawPile, storage } = setupWithIncludedDeckAB()

    drawPile.importDeck(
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
    expect(drawPile.state.rejectedRows).toEqual(expectedRejectedRows)
    expect(reloaded.drawPile.state.rejectedRows).toEqual(expectedRejectedRows)
  })

  it('removes the imported Deck and stops drawing its Songs, also after a reload', async () => {
    const firstSession = setupWithIncludedDeckAB(new InMemoryStorage(), fixedRandom(0.99))
    firstSession.drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')
    await settle()

    firstSession.drawPile.removeImportedDeck()
    const reloaded = setupWithIncludedDeckAB(firstSession.storage)

    expect(firstSession.drawPile.state.decks).toEqual([{ id: 'deck', name: 'Mazo', selected: true, songCount: 2 }])
    expect(firstSession.drawPile.state.rejectedRows).toEqual([])
    expect(reloaded.drawPile.state.decks).toEqual([{ id: 'deck', name: 'Mazo', selected: true, songCount: 2 }])
    expect((await drawUntilExhausted(firstSession.drawPile)).sort()).toEqual(['Song A', 'Song B'])
  })

  it('looks up the next Snippet again right after a Deck is imported', async () => {
    const { drawPile, transport } = setupDrawPile([])
    await settle()
    const requestsBeforeImport = transport.requests.length

    drawPile.importDeck(
      `type,url,top,center,bottom
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C`,
      'c.csv',
    )
    await settle()

    expect(transport.requests.slice(requestsBeforeImport)).toEqual([itunesSearch('C')])
  })

  it('keeps the current Decks and draw order when the imported CSV has no valid Song', async () => {
    const firstSession = setupWithIncludedDeckAB()
    const firstTitle = await drawTitle(firstSession.drawPile)

    const imported = firstSession.drawPile.importDeck(
      `not,a,deck
song,https://example.com/not-spotify,Broken Song,1970,Broken Artist`,
      'broken.csv',
    )
    const { drawPile } = setupWithIncludedDeckAB(firstSession.storage)

    expect(imported).toBe(false)
    expect(drawPile.state.decks).toEqual([{ id: 'deck', name: 'Mazo', selected: true, songCount: 2 }])
    expect([firstTitle, ...(await drawUntilExhausted(drawPile))].sort()).toEqual(['Song A', 'Song B'])
  })

  it('keeps drawn Songs drawn and shuffles the imported ones into the remaining order', async () => {
    const { drawPile } = setupWithIncludedDeckAB()
    const firstTitle = await drawTitle(drawPile)

    drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect([firstTitle, ...(await drawUntilExhausted(drawPile))].sort()).toEqual([
      'Song A',
      'Song B',
      'Song C',
      'Song D',
    ])
  })

  it('draws the imported Songs once the Draw pile was exhausted', async () => {
    const { drawPile } = setupWithIncludedDeckAB()
    await drawUntilExhausted(drawPile)

    drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song C', 'Song D'])
  })

  it('adds Songs new to the Deck to a stored draw order without bringing back drawn Songs', async () => {
    const firstSession = setupWithIncludedDeckAB()
    const firstTitle = await drawTitle(firstSession.drawPile)
    const { drawPile } = setupDrawPile(
      singleIncludedDeck(`${INCLUDED_DECK_AB_CSV}\nsong,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C`),
      firstSession.storage,
      seededRandom(7),
    )

    const titlesAfterUpdate = await drawUntilExhausted(drawPile)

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
  return setupDrawPile(THREE_INCLUDED_DECKS, storage, random)
}

describe('Included Decks', () => {
  it('lists every Included Deck by name, all selected on first launch', () => {
    const { drawPile } = setupThreeDecks()

    expect(drawPile.state.decks.map(({ id, name, selected }) => ({ id, name, selected }))).toEqual([
      { id: 'pop', name: 'Pop', selected: true },
      { id: 'rock', name: 'Rock', selected: true },
      { id: 'latin', name: 'Latino', selected: true },
    ])
  })

  it('counts the Songs of each Deck, whether it is selected or not', () => {
    const { drawPile } = setupThreeDecks()

    drawPile.setDeckSelected('rock', false)
    drawPile.importDeck(IMPORTED_DECK_CD_CSV, 'cd.csv')

    expect(drawPile.state.decks.map(({ songCount }) => songCount)).toEqual([2, 2, 1, 2])
  })

  it('counts the Songs the selection allows, once each when two selected Decks share a Song', () => {
    const { drawPile } = setupThreeDecks()
    const allDecks = drawPile.state.songCount

    drawPile.setDeckSelected('latin', false)
    const popAndRock = drawPile.state.songCount
    drawPile.setDeckSelected('pop', false)

    expect([allDecks, popAndRock, drawPile.state.songCount]).toEqual([4, 3, 2])
  })

  it('draws only from the selected Decks, a Song shared by two of them once', async () => {
    const { drawPile } = setupThreeDecks()

    drawPile.setDeckSelected('latin', false)

    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song A', 'Song B', 'Song C'])
  })

  it('keeps the selection after the app is reloaded', async () => {
    const firstSession = setupThreeDecks()
    firstSession.drawPile.setDeckSelected('rock', false)

    const { drawPile } = setupThreeDecks(firstSession.storage)

    expect(drawPile.state.decks.map(({ selected }) => selected)).toEqual([true, false, true])
    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song A', 'Song B', 'Song D'])
  })

  it('never brings back a drawn Song when its Deck is deselected and selected again', async () => {
    const { drawPile } = setupThreeDecks()
    drawPile.setDeckSelected('rock', false)
    drawPile.setDeckSelected('latin', false)
    const firstTitle = await drawTitle(drawPile)

    drawPile.setDeckSelected('pop', false)
    drawPile.setDeckSelected('rock', true)
    const rockTitles = await drawTitles(drawPile, 1)
    drawPile.setDeckSelected('pop', true)
    drawPile.setDeckSelected('latin', true)
    const remainingTitles = await drawUntilExhausted(drawPile)

    expect([firstTitle, ...rockTitles, ...remainingTitles].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('shuffles the Songs of a newly selected Deck into the remaining draw order', async () => {
    const positionsOfSongD = new Set<number>()
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { drawPile } = setupThreeDecks(new InMemoryStorage(), seededRandom(seed))
      drawPile.setDeckSelected('latin', false)
      await drawTitle(drawPile)
      drawPile.setDeckSelected('latin', true)
      positionsOfSongD.add((await drawUntilExhausted(drawPile)).indexOf('Song D'))
    }

    expect(positionsOfSongD.size).toBeGreaterThan(1)
  })

  it('discards the next Song already prepared when its Deck is deselected', async () => {
    const { drawPile } = setupThreeDecks(new InMemoryStorage(), fixedRandom(0.99))
    await settle()

    drawPile.setDeckSelected('latin', false)

    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song A', 'Song B', 'Song C'])
  })

  it('prepares the next Song of the new selection as soon as a Deck is deselected', async () => {
    const { drawPile, transport } = setupThreeDecks(new InMemoryStorage(), fixedRandom(0.99))
    drawPile.subscribe(() => {})
    await settle()
    drawPile.setDeckSelected('latin', false)
    await settle()
    const requestsBeforeTaking = transport.requests.length

    const next = await drawPile.takeNext()

    expect(next?.kind === 'song' ? next.song.title : undefined).not.toBe('Song D')
    expect(transport.requests).toHaveLength(requestsBeforeTaking)
  })

  it('reshuffles exactly the current selection on "Barajar de nuevo" once it is exhausted', async () => {
    const { drawPile } = setupThreeDecks()
    drawPile.setDeckSelected('pop', false)
    drawPile.setDeckSelected('latin', false)
    const firstRound = await drawUntilExhausted(drawPile)

    drawPile.reshuffle()

    expect(firstRound.sort()).toEqual(['Song B', 'Song C'])
    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song B', 'Song C'])
  })

  it('has no next Song when the selection allows no Song', () => {
    const { drawPile } = setupThreeDecks()
    for (const { id } of drawPile.state.decks) drawPile.setDeckSelected(id, false)

    expect(drawPile.state.songCount).toBe(0)
    expect(drawPile.hasNextSong()).toBe(false)
  })
})

const decadeDeckCsvOf = (...songs: [string, number][]) =>
  ['type,url,top,center,bottom', ...songs.map(([letter, year]) => `song,,Song ${letter},${year},Artist ${letter}`)].join('\n')

const DECADE_DECKS = [
  { id: 'oldies', name: 'Oldies', csv: decadeDeckCsvOf(['A', 1961], ['B', 1972]) },
  { id: 'modern', name: 'Modern', csv: decadeDeckCsvOf(['B', 1972], ['C', 1983], ['D', 1989]) },
]

function setupDecadeDecks(storage = new InMemoryStorage(), random = seededRandom(42)) {
  return setupDrawPile(DECADE_DECKS, storage, random)
}

describe('Decade filter', () => {
  it('lists every decade with a Song in the available Decks, all allowed on first launch', () => {
    const { drawPile } = setupDecadeDecks()
    drawPile.setDeckSelected('oldies', false)

    expect(drawPile.state.decades).toEqual([
      { decade: 1960, allowed: true },
      { decade: 1970, allowed: true },
      { decade: 1980, allowed: true },
    ])
  })

  it('draws only the Songs of the selected Decks released in an allowed decade', async () => {
    const { drawPile } = setupDecadeDecks()

    drawPile.setDecadeAllowed(1970, false)

    expect(drawPile.state.decades).toEqual([
      { decade: 1960, allowed: true },
      { decade: 1970, allowed: false },
      { decade: 1980, allowed: true },
    ])
    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song A', 'Song C', 'Song D'])
  })

  it('counts the Songs allowed by both the Deck selection and the Decade filter', () => {
    const { drawPile } = setupDecadeDecks()
    const everything = drawPile.state.songCount

    drawPile.setDecadeAllowed(1980, false)
    const withoutEighties = drawPile.state.songCount
    drawPile.setDeckSelected('modern', false)

    expect([everything, withoutEighties, drawPile.state.songCount]).toEqual([4, 2, 2])
  })

  it('keeps the filter after the app is reloaded', async () => {
    const firstSession = setupDecadeDecks()
    firstSession.drawPile.setDecadeAllowed(1960, false)

    const { drawPile } = setupDecadeDecks(firstSession.storage)

    expect(drawPile.state.decades.map(({ allowed }) => allowed)).toEqual([false, true, true])
    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song B', 'Song C', 'Song D'])
  })

  it('shuffles the Songs of a newly allowed decade into the remaining draw order without bringing back drawn Songs', async () => {
    const positionsOfSongA = new Set<number>()
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { drawPile } = setupDecadeDecks(new InMemoryStorage(), seededRandom(seed))
      drawPile.setDecadeAllowed(1960, false)
      drawPile.reshuffle()
      const firstTitle = await drawTitle(drawPile)
      drawPile.setDecadeAllowed(1960, true)
      const remainingTitles = await drawUntilExhausted(drawPile)
      expect([firstTitle, ...remainingTitles].sort()).toEqual(SMALL_DECK_TITLES)
      positionsOfSongA.add(remainingTitles.indexOf('Song A'))
    }

    expect(positionsOfSongA.size).toBeGreaterThan(1)
  })

  it('never brings back a drawn Song when its decade is disallowed and allowed again', async () => {
    const { drawPile } = setupDecadeDecks()
    const firstTitle = await drawTitle(drawPile)

    drawPile.setDecadeAllowed(1960, false)
    drawPile.setDecadeAllowed(1970, false)
    drawPile.setDecadeAllowed(1980, false)
    drawPile.setDecadeAllowed(1960, true)
    drawPile.setDecadeAllowed(1970, true)
    drawPile.setDecadeAllowed(1980, true)

    expect([firstTitle, ...(await drawUntilExhausted(drawPile))].sort()).toEqual(SMALL_DECK_TITLES)
  })

  it('discards the next Song already prepared when its decade is disallowed', async () => {
    const { drawPile } = setupDecadeDecks(new InMemoryStorage(), fixedRandom(0.99))
    await settle()

    drawPile.setDecadeAllowed(1980, false)

    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song A', 'Song B'])
  })

  it('has no next Song when the filter allows no Song', () => {
    const { drawPile } = setupDecadeDecks()
    drawPile.setDeckSelected('oldies', false)
    drawPile.setDecadeAllowed(1970, false)
    drawPile.setDecadeAllowed(1980, false)

    expect(drawPile.state.songCount).toBe(0)
    expect(drawPile.hasNextSong()).toBe(false)
  })
})

const SILENT_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C`

function setupInOrder(transport: FakeTransport, storage = new InMemoryStorage()) {
  return setupDrawPile(singleIncludedDeck(SILENT_DECK_CSV), storage, fixedRandom(0), transport)
}

describe('Silent Songs', () => {
  it('skips a Song with no Snippet on either provider and takes the following one', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondFound(transport, 'B')
    const { drawPile } = setupInOrder(transport)

    const next = await drawPile.takeNext()

    expect(next).toMatchObject({ kind: 'song', song: { title: 'Song B' }, snippetUrl: snippetOf('B') })
  })

  it('never draws a Silent Song again, also after the app is reloaded and reshuffled', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondFound(transport, 'B')
    respondFound(transport, 'C')
    const firstSession = setupInOrder(transport)
    await drawTitle(firstSession.drawPile)
    const { drawPile } = setupInOrder(transport, firstSession.storage)

    drawPile.reshuffle()

    expect((await drawUntilExhausted(drawPile)).sort()).toEqual(['Song B', 'Song C'])
  })

  it('lists every Silent Song with its artist, title and year, also after the app is reloaded', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondSilent(transport, 'B')
    respondFound(transport, 'C')
    const firstSession = setupInOrder(transport)
    await firstSession.drawPile.takeNext()

    const { drawPile } = setupInOrder(transport, firstSession.storage)

    expect(drawPile.state.silentSongs).toEqual([
      { artist: 'Artist A', title: 'Song A', year: 1961 },
      { artist: 'Artist B', title: 'Song B', year: 1972 },
    ])
  })

  it('has no Silent Songs before any is found', () => {
    const { drawPile } = setupInOrder(new FakeTransport())

    expect(drawPile.state.silentSongs).toEqual([])
  })
})

describe('Next Song prefetch', () => {
  it('looks up the next Snippet as soon as the Draw pile is built, one Song ahead', async () => {
    const transport = new FakeTransport()
    respondFound(transport, 'A')
    respondFound(transport, 'B')
    setupInOrder(transport)

    await settle()

    expect(transport.requests).toEqual([itunesSearch('A')])
  })

  it('skips Silent Songs while preparing the next Song', async () => {
    const transport = new FakeTransport()
    respondSilent(transport, 'A')
    respondFound(transport, 'B')
    respondFound(transport, 'C')
    const { drawPile } = setupInOrder(transport)

    await settle()

    expect(transport.requests).toEqual([itunesSearch('A'), deezerSearch('A'), itunesSearch('B')])
    expect(drawPile.state.silentSongs).toEqual([{ artist: 'Artist A', title: 'Song A', year: 1961 }])
  })

  it('looks up the next Snippet once a Song is drawn, one Song ahead', async () => {
    const transport = new FakeTransport()
    respondFound(transport, 'A')
    respondFound(transport, 'B')
    respondFound(transport, 'C')
    const { drawPile } = setupInOrder(transport)
    await drawTitle(drawPile)

    await settle()

    expect(transport.requests).toEqual([itunesSearch('A'), itunesSearch('B')])
  })

  it('takes the prepared Snippet without looking it up again', async () => {
    const transport = new FakeTransport()
    respondFound(transport, 'A')
    const { drawPile } = setupInOrder(transport)
    await settle()

    const next = await drawPile.takeNext()

    expect(next).toMatchObject({ kind: 'song', snippetUrl: snippetOf('A') })
    expect(transport.requests).toEqual([itunesSearch('A')])
  })

  it('looks the Snippet up again when the prepared one found no connection', async () => {
    const transport = new FakeTransport()
    transport.fail(itunesSearch('A'))
    transport.fail(deezerSearch('A'))
    const { drawPile } = setupInOrder(transport)
    await settle()
    respondFound(transport, 'A')

    const next = await drawPile.takeNext()

    expect(next).toMatchObject({ kind: 'song', snippetUrl: snippetOf('A') })
  })
})
