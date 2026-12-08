import { describe, expect, it } from 'vitest'
import { CATEGORIES_BY_DIFFICULTY, categoryColour } from './categories'

describe('CATEGORIES_BY_DIFFICULTY', () => {
  it.each([
    ['beginners', ['before-2000', 'year-within-4', 'solo-or-group', 'decade', 'year-within-2']],
    ['experts', ['exact-year', 'year-within-3', 'title', 'decade', 'artist']],
  ] as const)('follows the clockwise order of the %s side of the disco ball', (difficulty, ids) => {
    expect(CATEGORIES_BY_DIFFICULTY[difficulty].map((category) => category.id)).toEqual(ids)
  })
})

describe('categoryColour', () => {
  it.each([
    ['before-2000', 'pink'],
    ['year-within-4', 'yellow'],
    ['solo-or-group', 'green'],
    ['decade', 'purple'],
    ['year-within-2', 'blue'],
    ['exact-year', 'pink'],
    ['year-within-3', 'blue'],
    ['title', 'green'],
    ['artist', 'yellow'],
  ] as const)('paints %s %s, as Hitster Bingo does', (id, colour) => {
    expect(categoryColour(id)).toBe(colour)
  })

  it('gives each Difficulty five different Category colours', () => {
    for (const categories of Object.values(CATEGORIES_BY_DIFFICULTY)) {
      expect(new Set(categories.map((category) => categoryColour(category.id))).size).toBe(5)
    }
  })
})
