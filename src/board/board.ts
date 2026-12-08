import type { CategoryColour } from '../game/categories'
import type { KeyValueStorage, RandomSource } from '../game/dependencies'

export type Square = { colour: CategoryColour; marked: boolean }

type StoredBoard = { colours: CategoryColour[]; marks: Set<number> }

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
  private stored: StoredBoard | undefined
  private readonly listeners = new Set<(board: Board) => void>()

  constructor(private readonly dependencies: BoardDependencies) {
    this.stored = parseStoredBoard(dependencies.storage.get(BOARD_KEY))
  }

  get exists(): boolean {
    return this.stored !== undefined
  }

  get squares(): Square[] {
    if (this.stored === undefined) return []
    const { colours, marks } = this.stored
    return colours.map((colour, index) => ({ colour, marked: marks.has(index) }))
  }

  get bingoLines(): number[][] {
    const marks = this.stored?.marks
    if (marks === undefined) return []
    return LINES.filter((line) => line.every((index) => marks.has(index))).map((line) => [...line])
  }

  get startingNewLosesMarks(): boolean {
    return (this.stored?.marks.size ?? 0) > 0 && this.bingoLines.length === 0
  }

  subscribe(listener: (board: Board) => void): () => void {
    this.listeners.add(listener)
    listener(this)
    return () => this.listeners.delete(listener)
  }

  startNew(): void {
    this.stored = { colours: generateColours(this.dependencies.random), marks: new Set() }
    this.save()
  }

  mark(index: number): void {
    if (this.stored === undefined || !isSquareIndex(index) || this.stored.marks.has(index)) return
    this.stored.marks.add(index)
    this.save()
  }

  unmark(index: number): void {
    if (this.stored === undefined || !this.stored.marks.has(index)) return
    this.stored.marks.delete(index)
    this.save()
  }

  openTurnMarking(colour: CategoryColour): TurnMarking {
    return new TurnMarking(this, colour)
  }

  private save(): void {
    if (this.stored === undefined) return
    const { colours, marks } = this.stored
    this.dependencies.storage.set(BOARD_KEY, JSON.stringify({ colours, marks: [...marks].sort((a, b) => a - b) }))
    for (const listener of this.listeners) listener(this)
  }
}

export class TurnMarking {
  private marked: number | undefined
  private closed = false

  constructor(
    private readonly board: Board,
    readonly colour: CategoryColour,
  ) {}

  get markedIndex(): number | undefined {
    if (this.marked === undefined || !this.board.squares[this.marked]?.marked) return undefined
    return this.marked
  }

  get hasFreeSquare(): boolean {
    return this.board.squares.some((square) => square.colour === this.colour && !square.marked)
  }

  mark(index: number): boolean {
    const square = this.board.squares[index]
    if (this.closed || this.markedIndex !== undefined) return false
    if (square === undefined || square.marked || square.colour !== this.colour) return false
    this.marked = index
    this.board.mark(index)
    return true
  }

  undo(): void {
    const index = this.markedIndex
    if (this.closed || index === undefined) return
    this.marked = undefined
    this.board.unmark(index)
  }

  close(): void {
    this.closed = true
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

function parseStoredBoard(stored: string | null): StoredBoard | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    if (typeof parsed !== 'object' || parsed === null || !('colours' in parsed)) return undefined
    const { colours } = parsed
    if (!Array.isArray(colours) || colours.length !== SQUARE_COUNT) return undefined
    if (!colours.every((colour) => COLOURS.includes(colour))) return undefined
    const marks = 'marks' in parsed && Array.isArray(parsed.marks) ? parsed.marks.filter(isSquareIndex) : []
    return { colours, marks: new Set(marks) }
  } catch {
    return undefined
  }
}

function isSquareIndex(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < SQUARE_COUNT
}

function range(length: number): number[] {
  return Array.from({ length }, (_, index) => index)
}
