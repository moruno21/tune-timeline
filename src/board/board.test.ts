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

describe('Bingo', () => {
  function startedBoard() {
    const board = createBoard({ storage: new InMemoryStorage(), random: seededRandom(1) })
    board.startNew()
    return board
  }

  function markAll(board: Board, indexes: number[]) {
    for (const index of indexes) board.mark(index)
  }

  it.each([
    ['row 1', [0, 1, 2, 3, 4]],
    ['row 2', [5, 6, 7, 8, 9]],
    ['row 3', [10, 11, 12, 13, 14]],
    ['row 4', [15, 16, 17, 18, 19]],
    ['row 5', [20, 21, 22, 23, 24]],
    ['column 1', [0, 5, 10, 15, 20]],
    ['column 2', [1, 6, 11, 16, 21]],
    ['column 3', [2, 7, 12, 17, 22]],
    ['column 4', [3, 8, 13, 18, 23]],
    ['column 5', [4, 9, 14, 19, 24]],
    ['the diagonal from the top left', [0, 6, 12, 18, 24]],
    ['the diagonal from the top right', [4, 8, 12, 16, 20]],
  ])('detects a Bingo on %s', (_, line) => {
    const board = startedBoard()

    markAll(board, line)

    expect(board.bingoLines).toEqual([line])
  })

  it('has no Bingo while a line is one Mark short', () => {
    const board = startedBoard()

    markAll(board, [0, 1, 2, 3, 6, 12, 18])

    expect(board.bingoLines).toEqual([])
  })

  it('removes a Bingo when one of its squares is unmarked', () => {
    const board = startedBoard()
    markAll(board, [5, 6, 7, 8, 9])

    board.unmark(7)

    expect(board.bingoLines).toEqual([])
  })

  it('adds a second Bingo alongside the first', () => {
    const board = startedBoard()
    markAll(board, [0, 1, 2, 3, 4])

    markAll(board, [5, 10, 15, 20])

    expect(board.bingoLines).toEqual([
      [0, 1, 2, 3, 4],
      [0, 5, 10, 15, 20],
    ])
  })

  it('keeps the remaining Bingo when a square of only the other line is unmarked', () => {
    const board = startedBoard()
    markAll(board, [0, 1, 2, 3, 4, 5, 10, 15, 20])

    board.unmark(3)

    expect(board.bingoLines).toEqual([[0, 5, 10, 15, 20]])
  })

  it('keeps marking after a Bingo', () => {
    const board = startedBoard()
    markAll(board, [0, 1, 2, 3, 4])

    board.mark(17)

    expect(board.squares[17].marked).toBe(true)
    expect(board.bingoLines).toEqual([[0, 1, 2, 3, 4]])
  })

  it('reads the Bingo lines back from a new Board module over the same storage', () => {
    const storage = new InMemoryStorage()
    const board = createBoard({ storage, random: seededRandom(1) })
    board.startNew()
    markAll(board, [4, 8, 12, 16, 20])

    expect(createBoard({ storage, random: seededRandom(2) }).bingoLines).toEqual([[4, 8, 12, 16, 20]])
  })

  it('has no Bingo lines without a Board', () => {
    expect(createBoard({ storage: new InMemoryStorage(), random: seededRandom(1) }).bingoLines).toEqual([])
  })
})

describe('Turn marking', () => {
  function startedBoard() {
    const board = createBoard({ storage: new InMemoryStorage(), random: seededRandom(1) })
    board.startNew()
    return board
  }

  function indexesOf(board: Board, colour: CategoryColour) {
    return board.squares.flatMap((square, index) => (square.colour === colour ? [index] : []))
  }

  function markedIndexes(board: Board) {
    return board.squares.flatMap((square, index) => (square.marked ? [index] : []))
  }

  it('marks a free square of the Turn colour', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    const marking = board.openTurnMarking('pink')

    expect(marking.mark(pinkSquare)).toBe(true)

    expect(markedIndexes(board)).toEqual([pinkSquare])
    expect(marking.markedIndex).toBe(pinkSquare)
  })

  it('tells subscribers about the Turn Mark once it is recorded', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    const marking = board.openTurnMarking('pink')
    const seen: (number | undefined)[] = []
    board.subscribe(() => seen.push(marking.markedIndex))

    marking.mark(pinkSquare)
    marking.undo()

    expect(seen).toEqual([undefined, pinkSquare, undefined])
  })

  it('refuses a square of another colour', () => {
    const board = startedBoard()
    const [blueSquare] = indexesOf(board, 'blue')
    const marking = board.openTurnMarking('pink')

    expect(marking.mark(blueSquare)).toBe(false)

    expect(markedIndexes(board)).toEqual([])
    expect(marking.markedIndex).toBeUndefined()
  })

  it('refuses a square of the Turn colour that is already marked', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    board.mark(pinkSquare)
    const marking = board.openTurnMarking('pink')

    expect(marking.mark(pinkSquare)).toBe(false)
    expect(marking.markedIndex).toBeUndefined()
  })

  it('refuses a second Mark in the same Turn', () => {
    const board = startedBoard()
    const [first, second] = indexesOf(board, 'pink')
    const marking = board.openTurnMarking('pink')
    marking.mark(first)

    expect(marking.mark(second)).toBe(false)

    expect(markedIndexes(board)).toEqual([first])
  })

  it('undoes the Turn Mark and lets it be replaced while open', () => {
    const board = startedBoard()
    const [first, second] = indexesOf(board, 'pink')
    const marking = board.openTurnMarking('pink')
    marking.mark(first)

    marking.undo()
    expect(markedIndexes(board)).toEqual([])
    expect(marking.markedIndex).toBeUndefined()

    expect(marking.mark(second)).toBe(true)
    expect(markedIndexes(board)).toEqual([second])
  })

  it('only undoes the Turn Mark, not earlier Marks', () => {
    const board = startedBoard()
    const [earlier, turnSquare] = indexesOf(board, 'pink')
    board.mark(earlier)
    const marking = board.openTurnMarking('pink')
    marking.mark(turnSquare)

    marking.undo()
    marking.undo()

    expect(markedIndexes(board)).toEqual([earlier])
  })

  it('allows no Mark and no undo once closed', () => {
    const board = startedBoard()
    const [first, second] = indexesOf(board, 'pink')
    const marking = board.openTurnMarking('pink')
    marking.mark(first)

    marking.close()
    marking.undo()

    expect(marking.mark(second)).toBe(false)
    expect(markedIndexes(board)).toEqual([first])
  })

  it('allows no Mark after closing even without one made', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    const marking = board.openTurnMarking('pink')

    marking.close()

    expect(marking.mark(pinkSquare)).toBe(false)
    expect(markedIndexes(board)).toEqual([])
  })

  it('reports when no free square of the Turn colour is left', () => {
    const board = startedBoard()
    const pinkSquares = indexesOf(board, 'pink')
    const [last, ...others] = pinkSquares
    for (const index of others) board.mark(index)

    const marking = board.openTurnMarking('pink')
    expect(marking.hasFreeSquare).toBe(true)

    board.mark(last)
    expect(marking.hasFreeSquare).toBe(false)
    expect(board.openTurnMarking('blue').hasFreeSquare).toBe(true)
  })
})

describe('Starting a new Board', () => {
  function startedBoard() {
    const board = createBoard({ storage: new InMemoryStorage(), random: seededRandom(1) })
    board.startNew()
    return board
  }

  it('loses no Marks without a Board', () => {
    const board = createBoard({ storage: new InMemoryStorage(), random: seededRandom(1) })

    expect(board.startingNewLosesMarks).toBe(false)
  })

  it('loses no Marks on an empty Board', () => {
    expect(startedBoard().startingNewLosesMarks).toBe(false)
  })

  it('loses Marks on a Board with Marks and no Bingo', () => {
    const board = startedBoard()

    board.mark(7)

    expect(board.startingNewLosesMarks).toBe(true)
  })

  it('loses no Marks worth keeping on a Board with a Bingo', () => {
    const board = startedBoard()

    for (const index of [0, 1, 2, 3, 4, 12]) board.mark(index)

    expect(board.startingNewLosesMarks).toBe(false)
  })

  it('loses Marks again once the Bingo is unmarked', () => {
    const board = startedBoard()
    for (const index of [0, 1, 2, 3, 4]) board.mark(index)

    board.unmark(2)

    expect(board.startingNewLosesMarks).toBe(true)
  })

  it('loses no Marks right after a new Board is started', () => {
    const board = startedBoard()
    board.mark(7)

    board.startNew()

    expect(board.startingNewLosesMarks).toBe(false)
  })
})
