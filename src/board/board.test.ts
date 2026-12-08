import { describe, expect, it } from 'vitest'
import type { CategoryColour } from '../game/categories'
import type { RandomSource } from '../game/dependencies'
import { InMemoryStorage, fixedRandom } from '../game/fakes'
import { type Board, createBoard, type Guess } from './board'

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

function markWithGuess(board: Board, index: number, text = `Guess ${index}`) {
  board.writeGuess(text)
  const marking = board.openTurnMarking(board.squares[index].colour)
  marking.mark(index)
  marking.close()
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

    markWithGuess(board, 7)
    expect(markedIndexes(board)).toEqual([7])

    board.unmark(7)
    expect(markedIndexes(board)).toEqual([])

    markWithGuess(board, 7)
    markWithGuess(board, 12)
    expect(markedIndexes(board)).toEqual([7, 12])
  })

  it('leaves a free square free when it is unmarked', () => {
    const board = startedBoard()
    markWithGuess(board, 3)

    board.unmark(9)

    expect(markedIndexes(board)).toEqual([3])
  })

  it('keeps the colours of marked squares', () => {
    const board = startedBoard()
    const colours = board.squares.map((square) => square.colour)

    markWithGuess(board, 3)

    expect(board.squares.map((square) => square.colour)).toEqual(colours)
  })

  it('reads the Marks back from a new Board module over the same storage', () => {
    const storage = new InMemoryStorage()
    const board = startedBoard(storage)
    markWithGuess(board, 0)
    markWithGuess(board, 24)
    markWithGuess(board, 5)
    board.unmark(5)

    const reopened = createBoard({ storage, random: seededRandom(2) })

    expect(markedIndexes(reopened)).toEqual([0, 24])
    expect(reopened.squares.map((square) => square.colour)).toEqual(board.squares.map((square) => square.colour))
  })

  it('clears the Marks when a new Board is started', () => {
    const storage = new InMemoryStorage()
    const board = startedBoard(storage)
    markWithGuess(board, 4)

    board.startNew()

    expect(markedIndexes(board)).toEqual([])
    expect(markedIndexes(createBoard({ storage, random: seededRandom(2) }))).toEqual([])
  })

  it('tells subscribers about every Mark', () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    const marking = board.openTurnMarking(board.squares[2].colour)
    const seen: number[][] = []
    board.subscribe((current) => seen.push(markedIndexes(current)))

    marking.mark(2)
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
    for (const index of indexes) markWithGuess(board, index)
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

    markWithGuess(board, 17)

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

  function revealWithHandedInGuess(board: Board, colour: CategoryColour, text = 'Guess') {
    board.writeGuess(text)
    board.handInGuess()
    return board.openTurnMarking(colour)
  }

  it('marks a free square of the Turn colour with the handed-in Guess', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    const marking = revealWithHandedInGuess(board, 'pink', 'Bohemian Rhapsody')

    expect(marking.mark(pinkSquare)).toBe(true)

    expect(markedIndexes(board)).toEqual([pinkSquare])
    expect(board.squares[pinkSquare].guess).toBe('Bohemian Rhapsody')
    expect(marking.markedIndex).toBe(pinkSquare)
    expect(board.guess).toEqual<Guess>({ status: 'draft', text: '' })
  })

  it('locks a written draft as a handed-in Guess at the Reveal', () => {
    const board = startedBoard()
    board.writeGuess('  1985 ')

    board.openTurnMarking('pink')

    expect(board.guess).toEqual<Guess>({ status: 'handedIn', text: '1985' })
  })

  it('keeps a Guess already handed in before the Reveal', () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    board.handInGuess()

    board.openTurnMarking('pink')

    expect(board.guess).toEqual<Guess>({ status: 'handedIn', text: 'Queen' })
  })

  it('marks with a draft locked in at the Reveal, without any judgement step', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    board.writeGuess('Queen')
    const marking = board.openTurnMarking('pink')

    expect(marking.mark(pinkSquare)).toBe(true)
    expect(board.squares[pinkSquare].guess).toBe('Queen')
  })

  it('refuses to mark without a handed-in Guess', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    const marking = board.openTurnMarking('pink')

    expect(marking.mark(pinkSquare)).toBe(false)
    expect(markedIndexes(board)).toEqual([])
  })

  it('yields no Guess from an empty draft and allows no Mark that Turn', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    board.writeGuess('   ')
    const marking = board.openTurnMarking('pink')

    board.writeGuess('Queen')
    expect(board.handInGuess()).toBe(false)

    expect(board.guess.status).toBe('draft')
    expect(board.writingGuessLocked).toBe(true)
    expect(marking.mark(pinkSquare)).toBe(false)
    expect(markedIndexes(board)).toEqual([])
  })

  it('lets a new Guess be written once Turn marking closes', () => {
    const board = startedBoard()
    const marking = board.openTurnMarking('pink')

    marking.close()
    board.writeGuess('Queen')

    expect(board.writingGuessLocked).toBe(false)
    expect(board.guess).toEqual<Guess>({ status: 'draft', text: 'Queen' })
  })

  it('discards a handed-in Guess without a Mark when Turn marking closes, also after a reload', () => {
    const storage = new InMemoryStorage()
    const board = createBoard({ storage, random: seededRandom(1) })
    board.startNew()
    board.writeGuess('Queen')
    const marking = board.openTurnMarking('pink')

    marking.close()

    expect(board.guess).toEqual<Guess>({ status: 'draft', text: '' })
    expect(createBoard({ storage, random: seededRandom(1) }).guess).toEqual<Guess>({ status: 'draft', text: '' })
  })

  it('returns the Guess to handed in when the Turn Mark is undone, so it can mark again', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    const marking = revealWithHandedInGuess(board, 'pink', 'Queen')
    marking.mark(pinkSquare)

    marking.undo()

    expect(board.guess).toEqual<Guess>({ status: 'handedIn', text: 'Queen' })
    expect(markedIndexes(board)).toEqual([])
    expect(marking.mark(pinkSquare)).toBe(true)
    expect(board.squares[pinkSquare].guess).toBe('Queen')
  })

  it('tells subscribers about the Turn Mark once it is recorded', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    const marking = revealWithHandedInGuess(board, 'pink')
    const seen: (number | undefined)[] = []
    board.subscribe(() => seen.push(marking.markedIndex))

    marking.mark(pinkSquare)
    marking.undo()

    expect(seen).toEqual([undefined, pinkSquare, undefined])
  })

  it('refuses a square of another colour', () => {
    const board = startedBoard()
    const [blueSquare] = indexesOf(board, 'blue')
    const marking = revealWithHandedInGuess(board, 'pink')

    expect(marking.mark(blueSquare)).toBe(false)

    expect(markedIndexes(board)).toEqual([])
    expect(marking.markedIndex).toBeUndefined()
  })

  it('refuses a square of the Turn colour that is already marked', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    markWithGuess(board, pinkSquare)
    const marking = revealWithHandedInGuess(board, 'pink')

    expect(marking.mark(pinkSquare)).toBe(false)
    expect(marking.markedIndex).toBeUndefined()
  })

  it('refuses a second Mark in the same Turn', () => {
    const board = startedBoard()
    const [first, second] = indexesOf(board, 'pink')
    const marking = revealWithHandedInGuess(board, 'pink')
    marking.mark(first)

    expect(marking.mark(second)).toBe(false)

    expect(markedIndexes(board)).toEqual([first])
  })

  it('undoes the Turn Mark and lets it be replaced while open', () => {
    const board = startedBoard()
    const [first, second] = indexesOf(board, 'pink')
    const marking = revealWithHandedInGuess(board, 'pink')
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
    markWithGuess(board, earlier)
    const marking = revealWithHandedInGuess(board, 'pink')
    marking.mark(turnSquare)

    marking.undo()
    marking.undo()

    expect(markedIndexes(board)).toEqual([earlier])
  })

  it('allows no Mark and no undo once closed', () => {
    const board = startedBoard()
    const [first, second] = indexesOf(board, 'pink')
    const marking = revealWithHandedInGuess(board, 'pink')
    marking.mark(first)

    marking.close()
    marking.undo()

    expect(marking.mark(second)).toBe(false)
    expect(markedIndexes(board)).toEqual([first])
  })

  it('allows no Mark after closing even without one made', () => {
    const board = startedBoard()
    const [pinkSquare] = indexesOf(board, 'pink')
    const marking = revealWithHandedInGuess(board, 'pink')

    marking.close()

    expect(marking.mark(pinkSquare)).toBe(false)
    expect(markedIndexes(board)).toEqual([])
  })

  it('offers the free squares of the Turn colour as markable while a handed-in Guess awaits its Mark', () => {
    const board = startedBoard()
    const [taken, ...free] = indexesOf(board, 'pink')
    markWithGuess(board, taken)

    const marking = revealWithHandedInGuess(board, 'pink')

    expect(marking.markableIndices).toEqual(free)
  })

  it('offers no markable square without a handed-in Guess', () => {
    const board = startedBoard()

    expect(board.openTurnMarking('pink').markableIndices).toEqual([])
  })

  it('offers no markable square once the Turn Mark is placed, and offers them again after undo', () => {
    const board = startedBoard()
    const pinkSquares = indexesOf(board, 'pink')
    const marking = revealWithHandedInGuess(board, 'pink')

    marking.mark(pinkSquares[0])
    expect(marking.markableIndices).toEqual([])

    marking.undo()
    expect(marking.markableIndices).toEqual(pinkSquares)
  })

  it('offers no markable square once closed', () => {
    const board = startedBoard()
    const marking = revealWithHandedInGuess(board, 'pink')

    marking.close()

    expect(marking.markableIndices).toEqual([])
  })

  it('reports when no free square of the Turn colour is left', () => {
    const board = startedBoard()
    const pinkSquares = indexesOf(board, 'pink')
    const [last, ...others] = pinkSquares
    for (const index of others) markWithGuess(board, index)

    const marking = revealWithHandedInGuess(board, 'pink')
    expect(marking.hasFreeSquare).toBe(true)

    marking.mark(last)
    marking.close()
    expect(marking.hasFreeSquare).toBe(false)
    expect(board.openTurnMarking('blue').hasFreeSquare).toBe(true)
  })
})

describe('Marking until the next Reveal', () => {
  function startedBoard(storage = new InMemoryStorage()) {
    const board = createBoard({ storage, random: seededRandom(1) })
    board.startNew()
    return board
  }

  function firstFree(board: Board, colour: CategoryColour) {
    return board.squares.findIndex((square) => square.colour === colour && !square.marked)
  }

  it('lets a player mark the previous Turn once the next Turn has started', () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    board.openTurnMarking('pink')

    board.startTurn()
    const square = firstFree(board, 'pink')

    expect(board.turnMarking?.mark(square)).toBe(true)
    expect(board.squares[square]).toEqual({ colour: 'pink', marked: true, guess: 'Queen' })
  })

  it("opens a fresh Guess for the next Turn without losing the previous Turn's handed-in Guess", () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    board.openTurnMarking('pink')

    board.startTurn()
    board.writeGuess('ABBA')
    expect(board.handInGuess()).toBe(true)

    expect(board.writingGuessLocked).toBe(false)
    expect(board.guess).toEqual<Guess>({ status: 'handedIn', text: 'ABBA' })
    expect(board.turnMarking?.awaitingGuess).toBe('Queen')
    const square = firstFree(board, 'pink')
    board.turnMarking?.mark(square)
    expect(board.squares[square].guess).toBe('Queen')
    expect(board.guess).toEqual<Guess>({ status: 'handedIn', text: 'ABBA' })
  })

  it("offers the previous Turn's free squares while the next Turn's Guess is still a draft", () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    const marking = board.openTurnMarking('pink')

    board.startTurn()

    const pinkSquares = board.squares.flatMap((square, index) => (square.colour === 'pink' ? [index] : []))
    expect(marking.markableIndices).toEqual(pinkSquares)
  })

  it("tells the previous Turn's marking apart from the current Turn's", () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    const marking = board.openTurnMarking('pink')
    expect(marking.fromPreviousTurn).toBe(false)

    board.startTurn()

    expect(marking.fromPreviousTurn).toBe(true)
    marking.mark(firstFree(board, 'pink'))
    expect(board.turnMark).toBeUndefined()
  })

  it("ends the previous Turn's marking at the next Reveal", () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    const previous = board.openTurnMarking('pink')
    board.startTurn()
    board.writeGuess('ABBA')

    const current = board.openTurnMarking('blue')

    expect(previous.mark(firstFree(board, 'pink'))).toBe(false)
    expect(board.turnMarking).toBe(current)
    expect(current.awaitingGuess).toBe('ABBA')
    expect(board.squares.some((square) => square.marked)).toBe(false)
  })

  it('keeps the same marking when the same Reveal is reported again', () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    const marking = board.openTurnMarking('pink')

    expect(board.openTurnMarking('pink')).toBe(marking)
    expect(marking.awaitingGuess).toBe('Queen')
  })

  it('keeps the pending Mark and the new draft across a reload during the next Turn', () => {
    const storage = new InMemoryStorage()
    const board = startedBoard(storage)
    board.writeGuess('Queen')
    board.openTurnMarking('pink')
    board.startTurn()
    board.writeGuess('AB')

    const reopened = createBoard({ storage, random: seededRandom(2) })
    const square = firstFree(reopened, 'pink')

    expect(reopened.guess).toEqual<Guess>({ status: 'draft', text: 'AB' })
    expect(reopened.writingGuessLocked).toBe(false)
    expect(reopened.turnMarking?.fromPreviousTurn).toBe(true)
    expect(reopened.turnMarking?.mark(square)).toBe(true)
    expect(reopened.squares[square].guess).toBe('Queen')
  })

  it("keeps a Turn's marking and its Mark across a reload during the Reveal", () => {
    const storage = new InMemoryStorage()
    const board = startedBoard(storage)
    board.writeGuess('Queen')
    const square = firstFree(board, 'pink')
    board.openTurnMarking('pink').mark(square)

    const reopened = createBoard({ storage, random: seededRandom(2) })

    expect(reopened.turnMark).toEqual({ index: square, guess: 'Queen' })
    reopened.turnMarking?.undo()
    expect(reopened.guess).toEqual<Guess>({ status: 'handedIn', text: 'Queen' })
  })

  it("lets the previous Turn's Mark be undone until the next Reveal", () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    const marking = board.openTurnMarking('pink')
    const square = firstFree(board, 'pink')
    marking.mark(square)

    board.startTurn()
    marking.undo()

    expect(board.squares[square].marked).toBe(false)
    expect(marking.awaitingGuess).toBe('Queen')
    expect(board.guess).toEqual<Guess>({ status: 'draft', text: '' })
  })

  it('carries no marking into the next Turn when no Reveal happened', () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    board.handInGuess()

    board.startTurn()

    expect(board.turnMarking).toBeUndefined()
    expect(board.guess).toEqual<Guess>({ status: 'handedIn', text: 'Queen' })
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

    markWithGuess(board, 7)

    expect(board.startingNewLosesMarks).toBe(true)
  })

  it('loses no Marks worth keeping on a Board with a Bingo', () => {
    const board = startedBoard()

    for (const index of [0, 1, 2, 3, 4, 12]) markWithGuess(board, index)

    expect(board.startingNewLosesMarks).toBe(false)
  })

  it('loses Marks again once the Bingo is unmarked', () => {
    const board = startedBoard()
    for (const index of [0, 1, 2, 3, 4]) markWithGuess(board, index)

    board.unmark(2)

    expect(board.startingNewLosesMarks).toBe(true)
  })

  it('loses no Marks right after a new Board is started', () => {
    const board = startedBoard()
    markWithGuess(board, 7)

    board.startNew()

    expect(board.startingNewLosesMarks).toBe(false)
  })
})

describe('Guess', () => {
  function startedBoard() {
    const board = createBoard({ storage: new InMemoryStorage(), random: seededRandom(1) })
    board.startNew()
    return board
  }

  it('edits the draft freely', () => {
    const board = startedBoard()
    expect(board.guess).toEqual({ status: 'draft', text: '' })

    board.writeGuess('Queen')
    board.writeGuess('Queen 1975')

    expect(board.guess).toEqual({ status: 'draft', text: 'Queen 1975' })
  })

  it('locks a handed-in Guess', () => {
    const board = startedBoard()
    board.writeGuess('Bohemian Rhapsody')

    expect(board.handInGuess()).toBe(true)
    board.writeGuess('Somebody to Love')

    expect(board.guess).toEqual({ status: 'handedIn', text: 'Bohemian Rhapsody' })
  })

  it('hands in the Guess without surrounding spaces', () => {
    const board = startedBoard()
    board.writeGuess('  Queen ')

    board.handInGuess()

    expect(board.guess).toEqual({ status: 'handedIn', text: 'Queen' })
  })

  it.each([[''], ['   ']])('refuses to hand in a blank draft %j', (text) => {
    const board = startedBoard()
    board.writeGuess(text)

    expect(board.handInGuess()).toBe(false)

    expect(board.guess).toEqual({ status: 'draft', text })
  })

  it('earns exactly one Mark, which stores the Guess', () => {
    const board = startedBoard()
    const [first, second] = board.squares.flatMap((square, index) => (square.colour === 'pink' ? [index] : []))
    board.writeGuess('1975')
    board.handInGuess()
    const marking = board.openTurnMarking('pink')

    marking.mark(first)
    marking.mark(second)

    expect(board.squares[first]).toEqual({ colour: 'pink', marked: true, guess: '1975' })
    expect(board.squares[second].marked).toBe(false)
    expect(board.guess).toEqual({ status: 'draft', text: '' })
  })

  it('keeps the handed-in Guess when its Mark lands on an already marked square', () => {
    const board = startedBoard()
    markWithGuess(board, 4, 'first')
    board.writeGuess('second')
    const marking = board.openTurnMarking(board.squares[4].colour)

    marking.mark(4)

    expect(board.squares[4].guess).toBe('first')
    expect(board.guess).toEqual({ status: 'handedIn', text: 'second' })
  })

  it('writes no new draft while a handed-in Guess awaits its Mark', () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    board.handInGuess()

    board.writeGuess('ABBA')

    expect(board.guess).toEqual({ status: 'handedIn', text: 'Queen' })
  })

  it('drops the Guess with its Mark without making it pending again', () => {
    const board = startedBoard()
    markWithGuess(board, 9, 'Queen')

    board.unmark(9)

    expect(board.squares[9]).toEqual({ colour: board.squares[9].colour, marked: false })
    expect(board.guess).toEqual({ status: 'draft', text: '' })
  })

  it('clears the pending Guess when a new Board is started', () => {
    const board = startedBoard()
    board.writeGuess('Queen')
    board.handInGuess()

    board.startNew()

    expect(board.guess).toEqual({ status: 'draft', text: '' })
  })

  it('tells subscribers about every change to the Guess', () => {
    const board = startedBoard()
    const seen: Guess[] = []
    board.subscribe((current) => seen.push(current.guess))

    board.writeGuess('Q')
    board.handInGuess()
    board.openTurnMarking('pink').close()

    expect(seen).toEqual([
      { status: 'draft', text: '' },
      { status: 'draft', text: 'Q' },
      { status: 'handedIn', text: 'Q' },
      { status: 'handedIn', text: 'Q' },
      { status: 'draft', text: '' },
    ])
  })
})

describe('Squares exposing their Guess', () => {
  it('exposes the Guess of a marked Square and none for a free Square', () => {
    const board = createBoard({ storage: new InMemoryStorage(), random: seededRandom(1) })
    board.startNew()

    markWithGuess(board, 3, 'Bohemian Rhapsody')

    expect(board.squares[3].guess).toBe('Bohemian Rhapsody')
    expect(board.squares[4]).not.toHaveProperty('guess')
  })
})

describe('Reloading Guesses', () => {
  function startedBoard(storage: InMemoryStorage) {
    const board = createBoard({ storage, random: seededRandom(1) })
    board.startNew()
    return board
  }

  function reopen(storage: InMemoryStorage) {
    return createBoard({ storage, random: seededRandom(2) })
  }

  it('reads back the draft', () => {
    const storage = new InMemoryStorage()
    startedBoard(storage).writeGuess('Queen 19')

    expect(reopen(storage).guess).toEqual({ status: 'draft', text: 'Queen 19' })
  })

  it('reads back a handed-in Guess, still locked', () => {
    const storage = new InMemoryStorage()
    const board = startedBoard(storage)
    board.writeGuess('Queen')
    board.handInGuess()

    const reopened = reopen(storage)
    reopened.writeGuess('ABBA')

    expect(reopened.guess).toEqual({ status: 'handedIn', text: 'Queen' })
  })

  it('reads a Guess stored in the old accepted state as handed in, which still earns one Mark', () => {
    const storage = new InMemoryStorage()
    const colours: CategoryColour[] = Array.from({ length: 25 }, (_, index) => COLOURS[index % 5])
    storage.set('temazo.board', JSON.stringify({ colours, marks: [], guess: { status: 'accepted', text: '1975' } }))

    const reopened = reopen(storage)
    expect(reopened.guess).toEqual({ status: 'handedIn', text: '1975' })
    reopened.openTurnMarking('blue').mark(6)

    expect(reopened.squares[6]).toEqual({ colour: 'blue', marked: true, guess: '1975' })
  })

  it('reads back each Mark with its Guess', () => {
    const storage = new InMemoryStorage()
    const board = startedBoard(storage)
    markWithGuess(board, 18, 'ABBA')
    markWithGuess(board, 2, 'Bohemian Rhapsody')

    const reopened = reopen(storage)

    expect(reopened.squares[2].guess).toBe('Bohemian Rhapsody')
    expect(reopened.squares[18].guess).toBe('ABBA')
    expect(reopened.squares).toEqual(board.squares)
  })

  it('loads a Board stored without Guesses with its colours and Marks', () => {
    const storage = new InMemoryStorage()
    const colours: CategoryColour[] = Array.from({ length: 25 }, (_, index) => COLOURS[index % 5])
    storage.set('temazo.board', JSON.stringify({ colours, marks: [0, 12] }))

    const board = reopen(storage)

    expect(board.squares.map((square) => square.colour)).toEqual(colours)
    expect(board.squares[0]).toEqual({ colour: 'pink', marked: true })
    expect(board.squares[12]).toEqual({ colour: 'yellow', marked: true })
    expect(board.squares.filter((square) => square.marked)).toHaveLength(2)
    expect(board.guess).toEqual({ status: 'draft', text: '' })
  })

  it('clears the pending Guess for good when a new Board is started', () => {
    const storage = new InMemoryStorage()
    const board = startedBoard(storage)
    board.writeGuess('Queen')
    board.handInGuess()

    board.startNew()

    expect(reopen(storage).guess).toEqual({ status: 'draft', text: '' })
  })
})
