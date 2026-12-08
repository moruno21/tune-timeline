import { describe, expect, it } from 'vitest'
import type { CategoryColour } from '../game/categories'
import type { RandomSource } from '../game/dependencies'
import { InMemoryStorage, fixedRandom } from '../game/fakes'
import { type Board, createBoard } from './board'

const COLOURS: CategoryColour[] = ['pink', 'blue', 'yellow', 'green', 'purple']

const LINES = [
  ...[0, 1, 2, 3, 4].map((row) => [0, 1, 2, 3, 4].map((column) => row * 5 + column)),
  ...[0, 1, 2, 3, 4].map((column) => [0, 1, 2, 3, 4].map((row) => row * 5 + column)),
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
]

function seededRandom(seed: number): RandomSource {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function newBoardColours(random: RandomSource) {
  const board = createBoard({ storage: new InMemoryStorage(), random })
  board.startNew()
  return board.squares.map((square) => square.colour)
}

function expectAtMostTwoOfAColourPerLine(colours: CategoryColour[]) {
  for (const line of LINES) {
    for (const colour of COLOURS) {
      expect(line.filter((index) => colours[index] === colour).length).toBeLessThanOrEqual(2)
    }
  }
}

describe('Board generation', () => {
  it('paints 25 squares with exactly five of each Category colour', () => {
    for (let seed = 0; seed < 200; seed++) {
      const colours = newBoardColours(seededRandom(seed))
      expect(colours).toHaveLength(25)
      for (const colour of COLOURS) expect(colours.filter((each) => each === colour)).toHaveLength(5)
    }
  })

  it('never puts more than two squares of one colour in a row, column or diagonal', () => {
    for (let seed = 0; seed < 200; seed++) expectAtMostTwoOfAColourPerLine(newBoardColours(seededRandom(seed)))
  })

  it('still generates a valid Board from a constant random source', () => {
    expectAtMostTwoOfAColourPerLine(newBoardColours(fixedRandom(0.99)))
    expectAtMostTwoOfAColourPerLine(newBoardColours(fixedRandom(0)))
  })

  it('generates different Boards from different seeds', () => {
    const boards = new Set([1, 2, 3, 4, 5].map((seed) => newBoardColours(seededRandom(seed)).join()))
    expect(boards.size).toBe(5)
  })
})

describe('Board', () => {
  it('has no Board until one is started', () => {
    const board = createBoard({ storage: new InMemoryStorage(), random: seededRandom(1) })
    expect(board.exists).toBe(false)
    expect(board.squares).toEqual([])
  })

  it('reads back the Board started earlier on the same device', () => {
    const storage = new InMemoryStorage()
    const board = createBoard({ storage, random: seededRandom(1) })
    board.startNew()

    const reopened = createBoard({ storage, random: seededRandom(2) })

    expect(reopened.exists).toBe(true)
    expect(reopened.squares).toEqual(board.squares)
  })

  it('replaces the Board when a new one is started', () => {
    const storage = new InMemoryStorage()
    const board = createBoard({ storage, random: seededRandom(1) })
    board.startNew()
    const first = board.squares

    board.startNew()

    expect(board.squares).not.toEqual(first)
    expect(createBoard({ storage, random: seededRandom(3) }).squares).toEqual(board.squares)
  })

  it('tells subscribers about the current Board and every new one', () => {
    const board = createBoard({ storage: new InMemoryStorage(), random: seededRandom(1) })
    const seen: boolean[] = []
    const unsubscribe = board.subscribe((current) => seen.push(current.exists))

    board.startNew()
    unsubscribe()
    board.startNew()

    expect(seen).toEqual([false, true])
  })
})

describe('Free marking', () => {
  function startedBoard(storage = new InMemoryStorage()) {
    const board = createBoard({ storage, random: seededRandom(1) })
    board.startNew()
    return board
  }

  function markedIndexes(board: Board) {
    return board.squares.flatMap((square, index) => (square.marked ? [index] : []))
  }

  it('starts a new Board with no Marks', () => {
    expect(markedIndexes(startedBoard())).toEqual([])
  })

  it('marks, unmarks and re-marks a square', () => {
    const board = startedBoard()

    board.mark(7)
    expect(markedIndexes(board)).toEqual([7])

    board.unmark(7)
    expect(markedIndexes(board)).toEqual([])

    board.mark(7)
    board.mark(12)
    expect(markedIndexes(board)).toEqual([7, 12])
  })

  it('leaves a free square free when it is unmarked', () => {
    const board = startedBoard()
    board.mark(3)

    board.unmark(9)

    expect(markedIndexes(board)).toEqual([3])
  })

  it('keeps the colours of marked squares', () => {
    const board = startedBoard()
    const colours = board.squares.map((square) => square.colour)

    board.mark(3)

    expect(board.squares.map((square) => square.colour)).toEqual(colours)
  })

  it('reads the Marks back from a new Board module over the same storage', () => {
    const storage = new InMemoryStorage()
    const board = startedBoard(storage)
    board.mark(0)
    board.mark(24)
    board.mark(5)
    board.unmark(5)

    const reopened = createBoard({ storage, random: seededRandom(2) })

    expect(markedIndexes(reopened)).toEqual([0, 24])
    expect(reopened.squares).toEqual(board.squares)
  })

  it('clears the Marks when a new Board is started', () => {
    const storage = new InMemoryStorage()
    const board = startedBoard(storage)
    board.mark(4)

    board.startNew()

    expect(markedIndexes(board)).toEqual([])
    expect(markedIndexes(createBoard({ storage, random: seededRandom(2) }))).toEqual([])
  })

  it('tells subscribers about every Mark', () => {
    const board = startedBoard()
    const seen: number[][] = []
    board.subscribe((current) => seen.push(markedIndexes(current)))

    board.mark(2)
    board.unmark(2)

    expect(seen).toEqual([[], [2], []])
  })
})
