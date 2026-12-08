import { describe, expect, it } from 'vitest'
import { InMemoryStorage, fixedRandom } from '../game/fakes'
import { type Board, createBoard } from './board'
import { onNewBingo } from './bingo-celebration'

function startedBoard(storage = new InMemoryStorage()) {
  const board = createBoard({ storage, random: fixedRandom(0.3) })
  board.startNew()
  return board
}

function markWithGuess(board: Board, index: number) {
  board.writeGuess(`Guess ${index}`)
  const marking = board.openTurnMarking(board.squares[index].colour)
  marking.mark(index)
  marking.close()
}

function markAll(board: Board, indexes: number[]) {
  for (const index of indexes) markWithGuess(board, index)
}

function celebrationsOf(board: Board) {
  const celebrations: number[][][] = []
  onNewBingo(board, (lines) => celebrations.push(lines))
  return celebrations
}

describe('Bingo celebration', () => {
  it('celebrates when a Mark completes a line', () => {
    const board = startedBoard()
    const celebrations = celebrationsOf(board)

    markAll(board, [0, 1, 2, 3, 4])

    expect(celebrations).toEqual([[[0, 1, 2, 3, 4]]])
  })

  it('does not celebrate Marks that complete no line', () => {
    const board = startedBoard()
    const celebrations = celebrationsOf(board)

    markAll(board, [0, 1, 2, 3, 6, 12, 18])

    expect(celebrations).toEqual([])
  })

  it('celebrates again when a later Mark completes another line', () => {
    const board = startedBoard()
    const celebrations = celebrationsOf(board)
    markAll(board, [0, 1, 2, 3, 4])

    markAll(board, [5, 10, 15, 20])

    expect(celebrations).toEqual([[[0, 1, 2, 3, 4]], [[0, 5, 10, 15, 20]]])
  })

  it('does not celebrate a Mark that keeps an existing Bingo without adding a line', () => {
    const board = startedBoard()
    const celebrations = celebrationsOf(board)
    markAll(board, [0, 1, 2, 3, 4])

    markAll(board, [7, 13])

    expect(celebrations).toEqual([[[0, 1, 2, 3, 4]]])
  })

  it('celebrates again when a line is lost by an unmark and regained by a Mark', () => {
    const board = startedBoard()
    const celebrations = celebrationsOf(board)
    markAll(board, [0, 1, 2, 3, 4])

    board.unmark(2)
    markWithGuess(board, 2)

    expect(celebrations).toEqual([[[0, 1, 2, 3, 4]], [[0, 1, 2, 3, 4]]])
  })

  it('celebrates every line a single Mark completes at once', () => {
    const board = startedBoard()
    const celebrations = celebrationsOf(board)
    markAll(board, [0, 1, 3, 4, 7, 12, 17, 22])

    markWithGuess(board, 2)

    expect(celebrations).toEqual([
      [
        [0, 1, 2, 3, 4],
        [2, 7, 12, 17, 22],
      ],
    ])
  })

  it('does not celebrate a Bingo the Board already had when it was loaded', () => {
    const storage = new InMemoryStorage()
    markAll(startedBoard(storage), [0, 1, 2, 3, 4])
    const reloaded = createBoard({ storage, random: fixedRandom(0.3) })

    const celebrations = celebrationsOf(reloaded)
    markWithGuess(reloaded, 12)

    expect(celebrations).toEqual([])
  })

  it('does not celebrate after unsubscribing', () => {
    const board = startedBoard()
    const celebrations: number[][][] = []
    const unsubscribe = onNewBingo(board, (lines) => celebrations.push(lines))

    unsubscribe()
    markAll(board, [0, 1, 2, 3, 4])

    expect(celebrations).toEqual([])
  })
})
