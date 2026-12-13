import { describe, expect, it } from 'vitest'
import { startsNewTurn } from './new-turn'

describe('startsNewTurn', () => {
  it.each(['card', 'exhausted', 'offline', 'waiting'] as const)(
    'starts a new Turn when a Phone Turn enters roulette from %s',
    (previous) => {
      expect(startsNewTurn(previous, 'roulette')).toBe(true)
    },
  )

  it.each([
    ['roulette', 'countdown'],
    ['countdown', 'snippet'],
    ['snippet', 'snippet'],
    ['snippet', 'card'],
    ['roulette', 'roulette'],
  ] as const)('does not start a new Turn when a Phone Turn goes from %s to %s', (previous, next) => {
    expect(startsNewTurn(previous, next)).toBe(false)
  })

  it.each(['reveal', 'waiting'] as const)('starts a new Turn when a Linked Turn enters roulette from %s', (previous) => {
    expect(startsNewTurn(previous, 'roulette')).toBe(true)
  })

  it.each([
    ['roulette', 'snippet'],
    ['snippet', 'reveal'],
    ['roulette', 'roulette'],
  ] as const)('does not start a new Turn when a Linked Turn goes from %s to %s', (previous, next) => {
    expect(startsNewTurn(previous, next)).toBe(false)
  })
})
