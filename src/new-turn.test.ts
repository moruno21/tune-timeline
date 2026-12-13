import { describe, expect, it } from 'vitest'
import { startsNewTurn } from './new-turn'

describe('startsNewTurn', () => {
  it.each(['revealed', 'exhausted', 'offline', 'lobby'] as const)(
    'starts a new Turn when a local Turn enters spinning from %s',
    (previous) => {
      expect(startsNewTurn(previous, 'spinning')).toBe(true)
    },
  )

  it.each([
    ['spinning', 'countdown'],
    ['countdown', 'playing'],
    ['playing', 'playing'],
    ['playing', 'revealed'],
    ['spinning', 'spinning'],
  ] as const)('does not start a new Turn when a local Turn goes from %s to %s', (previous, next) => {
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
