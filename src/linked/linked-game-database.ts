import { CATEGORIES_BY_DIFFICULTY, type Difficulty } from '../game/categories'
import type { Card } from '../game/game'
import type { LinkedTurn } from './linked-turn'

const GAMES_PATH = 'games'

export type SharedGuess = { handedIn: true; text?: string; marked?: true }

export type LinkedGamePlayer = {
  uid: string
  name?: string
  host: boolean
  bingoCalledAt?: number
  guess?: SharedGuess
}

export type LinkedGameSnapshot = {
  hostUid: string
  createdAt?: number
  ended: boolean
  started: boolean
  players: LinkedGamePlayer[]
}

type StoredGame = { hostUid: string; createdAt: number }

type StoredPlayer = { name: string }

type StoredGuess = { handedIn: true; text?: string; marked?: true }

type StoredTurn =
  | { phase: 'waiting' }
  | { phase: 'roulette' | 'snippet'; categoryId: string; difficulty: Difficulty }
  | { phase: 'reveal'; categoryId: string; difficulty: Difficulty; card: Card }

export function gamesPath(): string {
  return GAMES_PATH
}

export function gamePath(joinCode: string): string {
  return `${GAMES_PATH}/${joinCode}`
}

export function endedPath(joinCode: string): string {
  return `${gamePath(joinCode)}/ended`
}

export function turnPath(joinCode: string): string {
  return `${gamePath(joinCode)}/turn`
}

export function playerPath(joinCode: string, uid: string): string {
  return `${gamePath(joinCode)}/players/${uid}`
}

export function bingoCallPath(joinCode: string, uid: string): string {
  return `${playerPath(joinCode, uid)}/bingoCalledAt`
}

export function guessPath(joinCode: string, uid: string): string {
  return `${playerPath(joinCode, uid)}/guess`
}

export function encodeGame(hostUid: string, createdAt: number): StoredGame {
  return { hostUid, createdAt }
}

export function encodeEnded(): true {
  return true
}

export function encodePlayer(name: string): StoredPlayer {
  return { name }
}

export function encodeGuess(guess: SharedGuess | null): StoredGuess | null {
  if (guess === null) return null
  const { text, marked } = guess
  if (text === undefined) return { handedIn: true }
  return marked === true ? { handedIn: true, text, marked } : { handedIn: true, text }
}

export function encodeTurn(turn: LinkedTurn): StoredTurn {
  if (turn.phase === 'waiting') return { phase: 'waiting' }
  const { phase, category, difficulty } = turn
  if (phase !== 'reveal') return { phase, categoryId: category.id, difficulty }
  const { artist, year, title } = turn.card
  return { phase, categoryId: category.id, difficulty, card: { artist, year, title } }
}

export function parseGames(value: unknown): { joinCode: string; game: LinkedGameSnapshot }[] {
  if (!isRecord(value)) return []
  return Object.entries(value).flatMap(([joinCode, stored]) => {
    const game = parseGame(stored)
    return game === undefined ? [] : [{ joinCode, game }]
  })
}

export function parseGame(value: unknown): LinkedGameSnapshot | undefined {
  if (!isRecord(value) || typeof value.hostUid !== 'string') return undefined
  const { hostUid, createdAt, ended, turn, players } = value
  return {
    hostUid,
    ...(typeof createdAt === 'number' && { createdAt }),
    ended: ended === true,
    started: turn !== undefined,
    players: isRecord(players)
      ? Object.entries(players).flatMap(([uid, player]) =>
          isRecord(player) ? [parsePlayer(uid, player, uid === hostUid)] : [],
        )
      : [],
  }
}

function parsePlayer(
  uid: string,
  { name, bingoCalledAt, guess }: Record<string, unknown>,
  host: boolean,
): LinkedGamePlayer {
  const sharedGuess = parseGuess(guess)
  return {
    uid,
    ...(typeof name === 'string' && { name }),
    host,
    ...(typeof bingoCalledAt === 'number' && { bingoCalledAt }),
    ...(sharedGuess !== undefined && { guess: sharedGuess }),
  }
}

export function parseGuess(value: unknown): SharedGuess | undefined {
  if (!isRecord(value) || value.handedIn !== true) return undefined
  const { text, marked } = value
  if (typeof text !== 'string') return { handedIn: true }
  return marked === true ? { handedIn: true, text, marked } : { handedIn: true, text }
}

export function parseTurn(value: unknown): LinkedTurn {
  if (!isRecord(value)) return { phase: 'waiting' }
  const { phase, categoryId, difficulty, card } = value
  if (phase !== 'roulette' && phase !== 'snippet' && phase !== 'reveal') return { phase: 'waiting' }
  if (difficulty !== 'beginners' && difficulty !== 'experts') return { phase: 'waiting' }
  const category = CATEGORIES_BY_DIFFICULTY[difficulty].find(({ id }) => id === categoryId)
  if (category === undefined) return { phase: 'waiting' }
  if (phase !== 'reveal') return { phase, category, difficulty }
  if (!isCard(card)) return { phase: 'waiting' }
  return {
    phase,
    category,
    difficulty,
    card: { artist: card.artist, year: card.year, title: card.title },
  }
}

function isCard(value: unknown): value is Card {
  if (!isRecord(value)) return false
  const { artist, year, title } = value
  return typeof artist === 'string' && typeof year === 'number' && typeof title === 'string'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
