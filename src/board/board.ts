import type { CategoryColour } from '../game/categories'
import type { KeyValueStorage, RandomSource } from '../game/dependencies'

export type Square = { colour: CategoryColour }

export type BoardDependencies = {
  storage: KeyValueStorage
  random: RandomSource
}

const BOARD_KEY = 'temazo.board'
const SIZE = 5
const SQUARE_COUNT = SIZE * SIZE
const SQUARES_PER_COLOUR = 5
const MAX_SAME_COLOUR_PER_LINE = 2
const COLOURS: readonly CategoryColour[] = ['pink', 'blue', 'yellow', 'green', 'purple']

const LINES: readonly (readonly number[])[] = [
  ...range(SIZE).map((row) => range(SIZE).map((column) => row * SIZE + column)),
  ...range(SIZE).map((column) => range(SIZE).map((row) => row * SIZE + column)),
  range(SIZE).map((step) => step * SIZE + step),
  range(SIZE).map((step) => step * SIZE + (SIZE - 1 - step)),
]

const LINES_THROUGH_SQUARE = range(SQUARE_COUNT).map((index) => LINES.filter((line) => line.includes(index)))

export function createBoard(dependencies: BoardDependencies): Board {
  return new Board(dependencies)
}

export class Board {
  private colours: CategoryColour[] | undefined
  private readonly listeners = new Set<(board: Board) => void>()

  constructor(private readonly dependencies: BoardDependencies) {
    this.colours = parseStoredBoard(dependencies.storage.get(BOARD_KEY))
  }

  get exists(): boolean {
    return this.colours !== undefined
  }

  get squares(): Square[] {
    return (this.colours ?? []).map((colour) => ({ colour }))
  }

  subscribe(listener: (board: Board) => void): () => void {
    this.listeners.add(listener)
    listener(this)
    return () => this.listeners.delete(listener)
  }

  startNew(): void {
    this.colours = generateColours(this.dependencies.random)
    this.dependencies.storage.set(BOARD_KEY, JSON.stringify({ colours: this.colours }))
    for (const listener of this.listeners) listener(this)
  }
}

function generateColours(random: RandomSource): CategoryColour[] {
  const colours: CategoryColour[] = []
  const remaining = new Map(COLOURS.map((colour) => [colour, SQUARES_PER_COLOUR]))

  function fill(index: number): boolean {
    if (index === SQUARE_COUNT) return true
    for (const colour of shuffled(COLOURS, random)) {
      if (remaining.get(colour) === 0 || wouldCrowdALine(colours, index, colour)) continue
      colours[index] = colour
      remaining.set(colour, (remaining.get(colour) ?? 0) - 1)
      if (fill(index + 1)) return true
      remaining.set(colour, (remaining.get(colour) ?? 0) + 1)
    }
    colours.length = index
    return false
  }

  fill(0)
  return colours
}

function wouldCrowdALine(colours: CategoryColour[], index: number, colour: CategoryColour): boolean {
  return LINES_THROUGH_SQUARE[index].some(
    (line) => line.filter((other) => other < index && colours[other] === colour).length >= MAX_SAME_COLOUR_PER_LINE,
  )
}

function shuffled<T>(items: readonly T[], random: RandomSource): T[] {
  const pool = [...items]
  const result: T[] = []
  while (pool.length > 0) result.push(...pool.splice(Math.floor(random() * pool.length), 1))
  return result
}

function parseStoredBoard(stored: string | null): CategoryColour[] | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    if (typeof parsed !== 'object' || parsed === null || !('colours' in parsed)) return undefined
    const { colours } = parsed
    if (!Array.isArray(colours) || colours.length !== SQUARE_COUNT) return undefined
    if (!colours.every((colour) => COLOURS.includes(colour))) return undefined
    return colours
  } catch {
    return undefined
  }
}

function range(length: number): number[] {
  return Array.from({ length }, (_, index) => index)
}
