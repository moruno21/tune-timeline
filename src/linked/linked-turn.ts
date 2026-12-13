import type { Category, Difficulty } from '../game/categories'
import type { Card, Turn } from '../game/game'

export type LinkedTurn =
  | { phase: 'waiting' }
  | { phase: 'roulette'; category: Category; difficulty: Difficulty }
  | { phase: 'snippet'; category: Category; difficulty: Difficulty }
  | { phase: 'reveal'; category: Category; difficulty: Difficulty; card: Card }

export function linkedTurnOf(turn: Turn, difficulty: Difficulty): LinkedTurn {
  switch (turn.phase) {
    case 'spinning':
      return { phase: 'roulette', category: turn.category, difficulty }
    case 'countdown':
    case 'playing':
      return { phase: 'snippet', category: turn.category, difficulty }
    case 'revealed':
      return { phase: 'reveal', category: turn.category, difficulty, card: turn.card }
    default:
      return { phase: 'waiting' }
  }
}
