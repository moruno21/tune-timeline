import { describe, expect, it } from 'vitest'
import { isRemovable, removeInspectedMark, tapSquare, type SquareTapState } from './square-tap'

const MARKED = 2
const FREE = 5

function state(overrides: Partial<SquareTapState> = {}): SquareTapState {
  return {
    squares: Array.from({ length: 25 }, (_, index) => ({ marked: index === MARKED || index === 7 })),
    inspectedIndex: undefined,
    markable: new Set([FREE]),
    markedIndex: undefined,
    removalAllowed: false,
    ...overrides,
  }
}

describe('tapSquare', () => {
  it('inspects a marked square', () => {
    expect(tapSquare(state(), MARKED)).toEqual({ inspectedIndex: MARKED, action: { kind: 'none' } })
  })

  it('stops inspecting a marked square tapped again', () => {
    expect(tapSquare(state({ inspectedIndex: MARKED }), MARKED)).toEqual({
      inspectedIndex: undefined,
      action: { kind: 'none' },
    })
  })

  it('switches inspection to another marked square', () => {
    expect(tapSquare(state({ inspectedIndex: 7 }), MARKED)).toEqual({ inspectedIndex: MARKED, action: { kind: 'none' } })
  })

  it('marks a markable square and stops inspecting', () => {
    expect(tapSquare(state({ inspectedIndex: MARKED }), FREE)).toEqual({
      inspectedIndex: undefined,
      action: { kind: 'mark', index: FREE },
    })
  })

  it('does nothing but stop inspecting on a square that is not markable', () => {
    expect(tapSquare(state({ inspectedIndex: MARKED }), 9)).toEqual({ inspectedIndex: undefined, action: { kind: 'none' } })
  })
})

describe('isRemovable', () => {
  it('allows removing only the latest Turn Mark during a Turn', () => {
    const duringTurn = state({ markedIndex: MARKED })
    expect(isRemovable(duringTurn, MARKED)).toBe(true)
    expect(isRemovable(duringTurn, 7)).toBe(false)
  })

  it('allows removing any Mark when removal is allowed', () => {
    expect(isRemovable(state({ removalAllowed: true }), 7)).toBe(true)
  })

  it('allows removing no Mark otherwise', () => {
    expect(isRemovable(state(), MARKED)).toBe(false)
  })
})

describe('removeInspectedMark', () => {
  it('does nothing without an inspected square', () => {
    expect(removeInspectedMark(state({ removalAllowed: true }))).toEqual({
      inspectedIndex: undefined,
      action: { kind: 'none' },
    })
  })

  it('undoes the latest Turn Mark', () => {
    expect(removeInspectedMark(state({ inspectedIndex: MARKED, markedIndex: MARKED }))).toEqual({
      inspectedIndex: undefined,
      action: { kind: 'undo' },
    })
  })

  it('removes any other Mark when removal is allowed', () => {
    expect(removeInspectedMark(state({ inspectedIndex: 7, removalAllowed: true }))).toEqual({
      inspectedIndex: undefined,
      action: { kind: 'remove', index: 7 },
    })
  })

  it('keeps an earlier Mark during a Turn', () => {
    expect(removeInspectedMark(state({ inspectedIndex: 7, markedIndex: MARKED }))).toEqual({
      inspectedIndex: undefined,
      action: { kind: 'none' },
    })
  })
})
