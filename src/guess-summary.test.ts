import { describe, expect, it } from 'vitest'
import { summarizeHandedIn } from './guess-summary'

describe('summarizeHandedIn', () => {
  const guesses = (handedIn: boolean[]) => handedIn.map((value, index) => ({ name: `Player ${index}`, handedIn: value }))

  it.each([
    [[], '0/0 entregadas'],
    [[false, false, false], '0/3 entregadas'],
    [[true, false, true], '2/3 entregadas'],
    [[true, true], '2/2 entregadas'],
  ])('summarizes the handed-in Guesses %j as %s', (handedIn, summary) => {
    expect(summarizeHandedIn(guesses(handedIn))).toBe(summary)
  })
})
