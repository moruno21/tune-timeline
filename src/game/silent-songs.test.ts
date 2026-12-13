import { describe, expect, it } from 'vitest'
import { createDrawPile } from './draw-pile'
import { FakeClock, FakeSnippetFinder, InMemoryStorage, fixedRandom, singleIncludedDeck, startPhoneGame } from '../fakes'
import type { Game, Turn } from './game'

const DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B
song,https://open.spotify.com/track/CCCCCCCCCCCCCCCCCCCCCC,Song C,1983,Artist C`

const snippetOf = (letter: string) => `https://snippets.example/${letter}.m4a`

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function phoneDependencies(snippetFinder: FakeSnippetFinder, storage: InMemoryStorage) {
  return { includedDecks: singleIncludedDeck(DECK_CSV), snippetFinder, storage, random: fixedRandom(0), clock: new FakeClock() }
}

function setup(snippetFinder: FakeSnippetFinder, storage = new InMemoryStorage()) {
  const dependencies = phoneDependencies(snippetFinder, storage)
  const drawPile = createDrawPile(dependencies)
  const turns: Turn[] = []
  const game = startPhoneGame(dependencies, {}, drawPile)
  game.subscribe((turn) => turns.push(turn))
  return { game, drawPile, clock: dependencies.clock, storage, turns }
}

async function playTurn(game: Game, clock: FakeClock) {
  if (game.turn.phase === 'revealed' || game.turn.phase === 'offline') void game.nextSong()
  await settle()
  await clock.run(6000)
}

async function revealedTitle(game: Game, clock: FakeClock) {
  await playTurn(game, clock)
  game.reveal()
  return game.turn.phase === 'revealed' ? game.turn.card.title : undefined
}

describe('Silent Songs', () => {
  it('renders nothing about a skipped Song', async () => {
    const snippetFinder = new FakeSnippetFinder().missing('Song A').found('Song B', snippetOf('B'))
    const { game, clock, turns } = setup(snippetFinder)

    await revealedTitle(game, clock)

    expect(JSON.stringify(turns)).not.toMatch(/Song A|Artist A|1961|snippets\.example\/A/)
  })
})

describe('No connection', () => {
  it('shows the no-connection state when the providers cannot be reached from the home screen', async () => {
    const { game, drawPile, clock } = setup(new FakeSnippetFinder().unreachable('Song A'))

    await playTurn(game, clock)

    expect(game.turn).toEqual({ phase: 'offline' })
    expect(drawPile.state.silentSongs).toEqual([])
  })

  it('shows the no-connection state when the providers cannot be reached from the Card', async () => {
    const snippetFinder = new FakeSnippetFinder().found('Song A', snippetOf('A')).unreachable('Song B')
    const { game, clock } = setup(snippetFinder)
    await revealedTitle(game, clock)

    await playTurn(game, clock)

    expect(game.turn).toEqual({ phase: 'offline' })
  })

  it('plays the same Song once the connection is back', async () => {
    const snippetFinder = new FakeSnippetFinder().unreachable('Song A')
    const { game, drawPile, clock } = setup(snippetFinder)
    await playTurn(game, clock)
    snippetFinder.found('Song A', snippetOf('A'))

    expect(await revealedTitle(game, clock)).toBe('Song A')
    expect(drawPile.state.silentSongs).toEqual([])
  })
})

describe('Next Song prefetch', () => {
  it('starts a Game on the exhausted screen when every remaining Song turns out Silent', async () => {
    const snippetFinder = new FakeSnippetFinder().missing('Song A').missing('Song B').missing('Song C')
    const dependencies = phoneDependencies(snippetFinder, new InMemoryStorage())
    const drawPile = createDrawPile(dependencies)
    await settle()

    const game = startPhoneGame(dependencies, {}, drawPile)

    expect(game.turn).toEqual({ phase: 'exhausted' })
  })
})
