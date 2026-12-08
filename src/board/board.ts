import type { CategoryColour } from '../game/categories'
import type { KeyValueStorage, RandomSource } from '../game/dependencies'

export type Square = { colour: CategoryColour; marked: boolean; guess?: string }

export type Guess = { status: 'draft' | 'handedIn'; text: string }

const EMPTY_DRAFT: Guess = { status: 'draft', text: '' }

type StoredBoard = { colours: CategoryColour[]; marks: Map<number, string | undefined> }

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
  private pendingGuess: Guess
  private openMarking: TurnMarking | undefined
  private readonly listeners = new Set<(board: Board) => void>()

  constructor(private readonly dependencies: BoardDependencies) {
    const record = parseStoredRecord(dependencies.storage.get(BOARD_KEY))
    this.stored = record?.board
    this.pendingGuess = record?.guess ?? EMPTY_DRAFT
  }

  get exists(): boolean {
    return this.stored !== undefined
  }

  get squares(): Square[] {
    if (this.stored === undefined) return []
    const { colours, marks } = this.stored
    return colours.map((colour, index) => {
      const guess = marks.get(index)
      return guess === undefined ? { colour, marked: marks.has(index) } : { colour, marked: true, guess }
    })
  }

  get bingoLines(): number[][] {
    const marks = this.stored?.marks
    if (marks === undefined) return []
    return LINES.filter((line) => line.every((index) => marks.has(index))).map((line) => [...line])
  }

  get startingNewLosesMarks(): boolean {
    return (this.stored?.marks.size ?? 0) > 0 && this.bingoLines.length === 0
  }

  get guess(): Guess {
    return this.pendingGuess
  }

  get turnMark(): { index: number; guess?: string } | undefined {
    const index = this.openMarking?.markedIndex
    if (index === undefined) return undefined
    const guess = this.stored?.marks.get(index)
    return guess === undefined ? { index } : { index, guess }
  }

  get writingGuessLocked(): boolean {
    return this.openMarking !== undefined
  }

  writeGuess(text: string): void {
    if (this.pendingGuess.status !== 'draft' || this.writingGuessLocked) return
    this.pendingGuess = { status: 'draft', text }
    this.save()
  }

  handInGuess(): boolean {
    const text = this.pendingGuess.text.trim()
    if (this.pendingGuess.status !== 'draft' || this.writingGuessLocked || text === '') return false
    this.pendingGuess = { status: 'handedIn', text }
    this.save()
    return true
  }

  subscribe(listener: (board: Board) => void): () => void {
    this.listeners.add(listener)
    listener(this)
    return () => this.listeners.delete(listener)
  }

  startNew(): void {
    this.stored = { colours: generateColours(this.dependencies.random), marks: new Map() }
    this.pendingGuess = EMPTY_DRAFT
    this.save()
  }

  unmark(index: number): void {
    if (this.stored === undefined || !this.stored.marks.has(index)) return
    this.stored.marks.delete(index)
    this.save()
  }

  openTurnMarking(colour: CategoryColour): TurnMarking {
    this.openMarking?.close()
    this.handInGuess()
    const marking = new TurnMarking(this, colour, {
      place: (index) => this.placeTurnMark(index),
      takeBack: (index) => this.takeBackTurnMark(index),
      close: () => this.closeTurnMarking(marking),
    })
    this.openMarking = marking
    this.notify()
    return marking
  }

  private placeTurnMark(index: number): boolean {
    if (this.pendingGuess.status !== 'handedIn' || !this.placeMark(index, this.pendingGuess.text)) return false
    this.pendingGuess = EMPTY_DRAFT
    this.save()
    return true
  }

  private takeBackTurnMark(index: number): void {
    const guess = this.stored?.marks.get(index)
    if (guess === undefined || this.pendingGuess.status !== 'draft') return
    this.stored?.marks.delete(index)
    this.pendingGuess = { status: 'handedIn', text: guess }
    this.save()
  }

  private closeTurnMarking(marking: TurnMarking): void {
    if (this.openMarking !== marking) return
    this.openMarking = undefined
    if (this.pendingGuess.status === 'handedIn') this.pendingGuess = EMPTY_DRAFT
    this.save()
  }

  private placeMark(index: number, guess: string | undefined): boolean {
    if (this.stored === undefined || !isSquareIndex(index) || this.stored.marks.has(index)) return false
    this.stored.marks.set(index, guess)
    return true
  }

  private save(): void {
    if (this.stored !== undefined) {
      const marks = [...this.stored.marks].sort(([a], [b]) => a - b).map(([index, guess]) => ({ index, guess }))
      const record = { colours: this.stored.colours, marks, guess: this.pendingGuess }
      this.dependencies.storage.set(BOARD_KEY, JSON.stringify(record))
    }
    this.notify()
  }

  private notify(): void {
    for (const listener of this.listeners) listener(this)
  }
}

export class TurnMarking {
  private marked: number | undefined
  private closed = false

  constructor(
    private readonly board: Board,
    readonly colour: CategoryColour,
    private readonly turn: { place: (index: number) => boolean; takeBack: (index: number) => void; close: () => void },
  ) {}

  get markedIndex(): number | undefined {
    if (this.marked === undefined || !this.board.squares[this.marked]?.marked) return undefined
    return this.marked
  }

  get hasFreeSquare(): boolean {
    return this.board.squares.some((square) => square.colour === this.colour && !square.marked)
  }

  get markableIndices(): number[] {
    if (this.closed || this.markedIndex !== undefined || this.board.guess.status !== 'handedIn') return []
    return this.board.squares.flatMap((square, index) =>
      square.colour === this.colour && !square.marked ? [index] : [],
    )
  }

  mark(index: number): boolean {
    const square = this.board.squares[index]
    if (this.closed || this.markedIndex !== undefined) return false
    if (square === undefined || square.marked || square.colour !== this.colour) return false
    this.marked = index
    if (this.turn.place(index)) return true
    this.marked = undefined
    return false
  }

  undo(): void {
    const index = this.markedIndex
    if (this.closed || index === undefined) return
    this.marked = undefined
    this.turn.takeBack(index)
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.turn.close()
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

function parseStoredRecord(stored: string | null): { board: StoredBoard; guess: Guess } | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    if (typeof parsed !== 'object' || parsed === null || !('colours' in parsed)) return undefined
    const { colours } = parsed
    if (!Array.isArray(colours) || colours.length !== SQUARE_COUNT) return undefined
    if (!colours.every((colour) => COLOURS.includes(colour))) return undefined
    const marks = 'marks' in parsed && Array.isArray(parsed.marks) ? parsed.marks.flatMap(parseStoredMark) : []
    const guess = 'guess' in parsed ? parseStoredGuess(parsed.guess) : EMPTY_DRAFT
    return { board: { colours, marks: new Map(marks) }, guess }
  } catch {
    return undefined
  }
}

function parseStoredMark(stored: unknown): [number, string | undefined][] {
  if (isSquareIndex(stored)) return [[stored, undefined]]
  if (typeof stored !== 'object' || stored === null || !('index' in stored) || !isSquareIndex(stored.index)) return []
  const guess = 'guess' in stored && typeof stored.guess === 'string' ? stored.guess : undefined
  return [[stored.index, guess]]
}

function parseStoredGuess(stored: unknown): Guess {
  if (typeof stored !== 'object' || stored === null || !('status' in stored) || !('text' in stored)) return EMPTY_DRAFT
  const { status, text } = stored
  if (typeof text !== 'string') return EMPTY_DRAFT
  if (status === 'draft') return { status, text }
  if ((status === 'handedIn' || status === 'accepted') && text.trim() !== '') return { status: 'handedIn', text }
  return EMPTY_DRAFT
}

function isSquareIndex(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < SQUARE_COUNT
}

function range(length: number): number[] {
  return Array.from({ length }, (_, index) => index)
}
