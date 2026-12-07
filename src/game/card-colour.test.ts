import { describe, expect, it } from 'vitest'
import { cardColour } from './card-colour'

describe('cardColour', () => {
  it.each([
    [1925, 'gold'],
    [1959, 'gold'],
    [1960, 'yellow'],
    [1969, 'yellow'],
    [1975, 'orange'],
    [1982, 'pink'],
    [1991, 'violet'],
    [2004, 'cyan'],
    [2013, 'lime'],
    [2020, 'red'],
    [2031, 'red'],
  ])('paints a Card from %i %s', (year, colour) => {
    expect(cardColour(year)).toBe(colour)
  })
})
