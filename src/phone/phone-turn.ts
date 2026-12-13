import type { Board } from '../board/board'
import { CATEGORIES_BY_DIFFICULTY, categoryColour, type Category, type Difficulty } from '../game/categories'
import type { Card, Playback, Turn } from '../game/game'
import type { LinkedTurn } from '../linked/linked-turn'

export type PhoneSnippet = { url: string; playback: Playback; take: number }

export type PhoneTurn =
  | { stage: 'waiting' }
  | { stage: 'roulette'; categories: readonly Category[]; category: Category }
  | { stage: 'countdown'; categories: readonly Category[]; category: Category }
  | { stage: 'snippet'; categories: readonly Category[]; category: Category; snippet?: PhoneSnippet }
  | { stage: 'card'; categories: readonly Category[]; category: Category; card: Card }
  | { stage: 'exhausted' }
  | { stage: 'offline' }

export function phoneTurnOfGame(turn: Turn, difficulty: Difficulty): PhoneTurn {
  const categories = CATEGORIES_BY_DIFFICULTY[difficulty]
  switch (turn.phase) {
    case 'lobby':
      return { stage: 'waiting' }
    case 'spinning':
      return { stage: 'roulette', categories, category: turn.category }
    case 'countdown':
      return { stage: 'countdown', categories, category: turn.category }
    case 'playing':
      return {
        stage: 'snippet',
        categories,
        category: turn.category,
        snippet: { url: turn.snippetUrl, playback: turn.playback, take: turn.take },
      }
    case 'revealed':
      return { stage: 'card', categories, category: turn.category, card: turn.card }
    case 'exhausted':
    case 'offline':
      return { stage: turn.phase }
  }
}

export function phoneTurnOfLinked(turn: LinkedTurn): PhoneTurn {
  if (turn.phase === 'waiting') return { stage: 'waiting' }
  const categories = CATEGORIES_BY_DIFFICULTY[turn.difficulty]
  if (turn.phase === 'reveal') return { stage: 'card', categories, category: turn.category, card: turn.card }
  return { stage: turn.phase, categories, category: turn.category }
}

export function markTurnOnBoard(board: Board, turn: PhoneTurn): void {
  if (turn.stage === 'card' && board.exists) board.openTurnMarking(categoryColour(turn.category.id))
  if (turn.stage === 'roulette') board.startTurn()
}
