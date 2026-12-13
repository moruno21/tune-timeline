import { describe, expect, it } from 'vitest'
import type { IncludedDeck } from './deck'
import { createDrawPile } from './draw-pile'
import { FakeSnippetFinder, InMemoryStorage, fixedRandom } from '../fakes'
import { snapshotSettings } from './game-settings'
import { createPreferences } from './preferences'

const SIXTIES_DECK_CSV = `type,url,top,center,bottom
song,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA,Song A,1961,Artist A
song,https://open.spotify.com/track/BBBBBBBBBBBBBBBBBBBBBB,Song B,1972,Artist B`

const INCLUDED_DECKS: IncludedDeck[] = [
  { id: 'rock', name: 'Rock', csv: SIXTIES_DECK_CSV },
  { id: 'pop', name: 'Pop', csv: SIXTIES_DECK_CSV },
]

function phoneOn(storage: InMemoryStorage) {
  const preferences = createPreferences({ storage })
  const drawPile = createDrawPile({
    includedDecks: INCLUDED_DECKS,
    snippetFinder: new FakeSnippetFinder(),
    storage,
    random: fixedRandom(0),
  })
  return { preferences, drawPile, snapshot: () => snapshotSettings(preferences, drawPile) }
}

describe('Game settings snapshot', () => {
  it('starts on Beginners, not linked, with every Deck selected and every decade allowed on first launch', () => {
    const { snapshot } = phoneOn(new InMemoryStorage())

    expect(snapshot()).toEqual({
      difficulty: 'beginners',
      linked: false,
      selectedDeckIds: ['rock', 'pop'],
      allowedDecades: [1960, 1970],
    })
  })

  it('takes the chosen Difficulty, "linked" choice, Decks and decades', () => {
    const { preferences, drawPile, snapshot } = phoneOn(new InMemoryStorage())

    preferences.setDifficulty('experts')
    preferences.setLinked(true)
    drawPile.setDeckSelected('pop', false)
    drawPile.setDecadeAllowed(1970, false)

    expect(snapshot()).toEqual({
      difficulty: 'experts',
      linked: true,
      selectedDeckIds: ['rock'],
      allowedDecades: [1960],
    })
  })

  it('remembers the Difficulty and the "linked" choice after the app is reloaded', () => {
    const storage = new InMemoryStorage()
    const firstLaunch = phoneOn(storage)
    firstLaunch.preferences.setDifficulty('experts')
    firstLaunch.preferences.setLinked(true)

    const { snapshot } = phoneOn(storage)

    expect(snapshot()).toMatchObject({ difficulty: 'experts', linked: true })
  })

  it('reads the Difficulty and the "linked" choice stored by earlier versions of the app', () => {
    const storage = new InMemoryStorage()
    storage.set('temazo.difficulty', 'experts')
    storage.set('temazo.linked', 'true')

    const { snapshot } = phoneOn(storage)

    expect(snapshot()).toMatchObject({ difficulty: 'experts', linked: true })
  })

  it('falls back to Beginners when the stored Difficulty is unreadable', () => {
    const storage = new InMemoryStorage()
    storage.set('temazo.difficulty', 'impossible')

    const { snapshot } = phoneOn(storage)

    expect(snapshot().difficulty).toBe('beginners')
  })

  it('does not follow settings changed after it was taken', () => {
    const { preferences, drawPile, snapshot } = phoneOn(new InMemoryStorage())
    const taken = snapshot()

    preferences.setDifficulty('experts')
    preferences.setLinked(true)
    drawPile.setDeckSelected('pop', false)
    drawPile.setDecadeAllowed(1970, false)

    expect(taken).toEqual({
      difficulty: 'beginners',
      linked: false,
      selectedDeckIds: ['rock', 'pop'],
      allowedDecades: [1960, 1970],
    })
  })

  it('cannot be changed once taken', () => {
    const { snapshot } = phoneOn(new InMemoryStorage())
    const taken = snapshot()

    expect(() => Object.assign(taken, { difficulty: 'experts' })).toThrow(TypeError)
    expect(() => (taken.selectedDeckIds as string[]).push('extra')).toThrow(TypeError)
    expect(() => (taken.allowedDecades as number[]).push(2020)).toThrow(TypeError)
    expect(taken.difficulty).toBe('beginners')
  })
})

describe('Preferences', () => {
  it('tells subscribers the current Difficulty and "linked" choice, and every change', () => {
    const { preferences } = phoneOn(new InMemoryStorage())
    const seen: unknown[] = []

    preferences.subscribe((state) => seen.push(state))
    preferences.setDifficulty('experts')
    preferences.setLinked(true)

    expect(seen).toEqual([
      { difficulty: 'beginners', linked: false },
      { difficulty: 'experts', linked: false },
      { difficulty: 'experts', linked: true },
    ])
  })

  it('stops telling a subscriber once it unsubscribes', () => {
    const { preferences } = phoneOn(new InMemoryStorage())
    const seen: unknown[] = []

    const unsubscribe = preferences.subscribe((state) => seen.push(state))
    unsubscribe()
    preferences.setDifficulty('experts')

    expect(seen).toHaveLength(1)
  })
})
