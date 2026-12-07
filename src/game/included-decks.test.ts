import { describe, expect, it } from 'vitest'
import { parseDeck } from './deck'
import { INCLUDED_DECK_FILES, INCLUDED_DECKS } from './included-decks'

const CURRENT_YEAR = new Date().getFullYear()

describe('Included Decks integrity', () => {
  it('ships every Deck CSV as a named Included Deck', () => {
    const shippedFiles = INCLUDED_DECKS.map(({ id }) => `./decks/${id}.csv`)

    expect(Object.keys(INCLUDED_DECK_FILES).sort()).toEqual(shippedFiles.sort())
    expect(INCLUDED_DECKS.length).toBeGreaterThan(0)
  })

  it.each(INCLUDED_DECKS.map((deck) => [deck.id, deck] as const))('%s has a name and parses with no rejected rows', (_, deck) => {
    const { songs, rejectedRows } = parseDeck(deck.csv)

    expect(deck.name.trim()).not.toBe('')
    expect(rejectedRows).toEqual([])
    expect(songs.length).toBeGreaterThan(0)
  })

  it.each(INCLUDED_DECKS.map((deck) => [deck.id, deck] as const))(`%s only has years between 1950 and ${CURRENT_YEAR}`, (_, deck) => {
    const yearsOutOfRange = parseDeck(deck.csv)
      .songs.filter(({ year }) => year < 1950 || year > CURRENT_YEAR)
      .map(({ artist, title, year }) => `${artist} - ${title} (${year})`)

    expect(yearsOutOfRange).toEqual([])
  })
})
