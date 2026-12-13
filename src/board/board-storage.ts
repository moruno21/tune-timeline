import type { CategoryColour } from '../game/categories'
import type { KeyValueStorage } from '../game/dependencies'
import { COLOURS, EMPTY_DRAFT, isSquareIndex, SQUARE_COUNT, type Guess, type TurnMarkingState } from './board'

export type BoardRecord = {
  colours: CategoryColour[]
  marks: Map<number, string | undefined>
  guess: Guess
  marking?: TurnMarkingState
}

const BOARD_KEY = 'temazo.board'

export function loadBoardRecord(storage: KeyValueStorage): BoardRecord | undefined {
  return parseStoredRecord(storage.get(BOARD_KEY))
}

export function saveBoardRecord(storage: KeyValueStorage, { colours, marks, guess, marking }: BoardRecord): void {
  const storedMarks = [...marks].sort(([a], [b]) => a - b).map(([index, markGuess]) => ({ index, guess: markGuess }))
  storage.set(BOARD_KEY, JSON.stringify({ colours, marks: storedMarks, guess, marking }))
}

function parseStoredRecord(stored: string | null): BoardRecord | undefined {
  if (stored === null) return undefined
  try {
    const parsed: unknown = JSON.parse(stored)
    if (typeof parsed !== 'object' || parsed === null || !('colours' in parsed)) return undefined
    const { colours } = parsed
    if (!Array.isArray(colours) || colours.length !== SQUARE_COUNT) return undefined
    if (!colours.every((colour) => COLOURS.includes(colour))) return undefined
    const marks = 'marks' in parsed && Array.isArray(parsed.marks) ? parsed.marks.flatMap(parseStoredMark) : []
    const guess = 'guess' in parsed ? parseStoredGuess(parsed.guess) : EMPTY_DRAFT
    const marking = 'marking' in parsed ? parseStoredMarking(parsed.marking) : undefined
    return { colours, marks: new Map(marks), guess, marking }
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

function parseStoredMarking(stored: unknown): TurnMarkingState | undefined {
  if (typeof stored !== 'object' || stored === null || !('colour' in stored)) return undefined
  const { colour } = stored
  if (!COLOURS.includes(colour as CategoryColour)) return undefined
  const state: TurnMarkingState = {
    colour: colour as CategoryColour,
    fromPreviousTurn: 'fromPreviousTurn' in stored && stored.fromPreviousTurn === true,
  }
  if ('awaitingGuess' in stored && typeof stored.awaitingGuess === 'string') state.awaitingGuess = stored.awaitingGuess
  if ('markedIndex' in stored && isSquareIndex(stored.markedIndex)) state.markedIndex = stored.markedIndex
  return state
}
