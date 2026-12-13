import { describe, expect, it } from 'vitest'
import { summarizeDecades, summarizeDecks, summarizeGameSettings } from './game-summary'

describe('summarizeDecks', () => {
  it.each([
    [[], 'Ninguno'],
    [['Rock'], 'Rock'],
    [['Rock', 'Pop español'], 'Rock y Pop español'],
    [['Rock', 'Pop español', 'Latino clásico'], 'Rock, Pop español y 1 más'],
    [['Rock', 'Pop español', 'Latino clásico', 'Hip-hop y R&B'], 'Rock, Pop español y 2 más'],
  ])('summarizes the selected Decks %j as %s', (names, summary) => {
    expect(summarizeDecks(names)).toBe(summary)
  })
})

describe('summarizeDecades', () => {
  const choices = (allowed: number[]) =>
    [1950, 1970, 1980, 1990, 2000, 2010, 2020].map((decade) => ({ decade, allowed: allowed.includes(decade) }))

  it.each([
    [[], 'Ninguna'],
    [[1980], '80s'],
    [[1970, 1980, 1990, 2000, 2010], '70s – 2010s'],
    [[1950, 2020], '50s – 2020s'],
  ])('summarizes the allowed decades %j as %s', (allowed, summary) => {
    expect(summarizeDecades(choices(allowed))).toBe(summary)
  })
})

describe('summarizeGameSettings', () => {
  const decks = [
    { id: 'rock', name: 'Rock' },
    { id: 'pop', name: 'Pop español' },
    { id: 'latin', name: 'Latino clásico' },
  ]

  it('summarizes the Difficulty, Decks and allowed decades of a Game', () => {
    const settings = {
      difficulty: 'experts',
      linked: true,
      selectedDeckIds: ['rock', 'latin'],
      allowedDecades: [1990, 1970, 1980],
    } as const

    expect(summarizeGameSettings(settings, decks)).toEqual({
      difficulty: 'Expertos',
      decks: 'Rock y Latino clásico',
      decades: '70s – 90s',
    })
  })
})
