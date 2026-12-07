import { describe, expect, it } from 'vitest'
import { cardColour, cardInk, inkOn } from './card-colour'

describe('cardColour', () => {
  it.each([
    [1925, 'gold'],
    [1959, 'gold'],
    [1960, 'yellow'],
    [1969, 'yellow'],
    [1975, 'orange'],
    [1982, 'pink'],
    [1991, 'violet'],
    [2004, 'blue'],
    [2013, 'green'],
    [2020, 'teal'],
    [2031, 'teal'],
  ])('paints a Card from %i %s', (year, colour) => {
    expect(cardColour(year)).toBe(colour)
  })
})

describe('inkOn', () => {
  it.each([
    ['#ffffff', 'dark'],
    ['#ffe14d', 'dark'],
    ['#000000', 'light'],
    ['#4a1fd8', 'light'],
    ['#12082e', 'light'],
  ])('writes on %s in %s ink', (hex, ink) => {
    expect(inkOn(hex)).toBe(ink)
  })
})

describe('cardInk', () => {
  it.each([
    ['gold', 'dark'],
    ['yellow', 'dark'],
    ['orange', 'dark'],
    ['pink', 'dark'],
    ['violet', 'dark'],
    ['blue', 'dark'],
    ['green', 'dark'],
    ['teal', 'dark'],
  ] as const)('writes on a %s Card in %s ink', (colour, ink) => {
    expect(cardInk(colour)).toBe(ink)
  })
})
