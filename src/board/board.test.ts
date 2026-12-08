import { describe, expect, it } from 'vitest'
import type { CategoryColour } from '../game/categories'
import type { RandomSource } from '../game/dependencies'
import { InMemoryStorage, fixedRandom } from '../game/fakes'
import { createBoard } from './board'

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
