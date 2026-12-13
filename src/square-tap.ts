import type { Square } from './board/board'

export type SquareTapState = {
  squares: readonly Pick<Square, 'marked'>[]
  inspectedIndex: number | undefined
  markable: ReadonlySet<number>
  markedIndex: number | undefined
  removalAllowed: boolean
}

export type SquareAction = { kind: 'mark'; index: number } | { kind: 'undo' } | { kind: 'remove'; index: number } | { kind: 'none' }

export type SquareTapResult = { inspectedIndex: number | undefined; action: SquareAction }

const NO_ACTION: SquareAction = { kind: 'none' }

export function tapSquare(state: SquareTapState, index: number): SquareTapResult {
  if (state.squares[index]?.marked) {
    return { inspectedIndex: index === state.inspectedIndex ? undefined : index, action: NO_ACTION }
  }
  return {
    inspectedIndex: undefined,
    action: state.markable.has(index) ? { kind: 'mark', index } : NO_ACTION,
  }
}

export function isRemovable(state: SquareTapState, index: number): boolean {
  return index === state.markedIndex || state.removalAllowed
}

export function removeInspectedMark(state: SquareTapState): SquareTapResult {
  const index = state.inspectedIndex
  if (index === undefined) return { inspectedIndex: undefined, action: NO_ACTION }
  if (index === state.markedIndex) return { inspectedIndex: undefined, action: { kind: 'undo' } }
  return { inspectedIndex: undefined, action: state.removalAllowed ? { kind: 'remove', index } : NO_ACTION }
}
