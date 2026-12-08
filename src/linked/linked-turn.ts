import { CATEGORIES_BY_DIFFICULTY, type Category, type Difficulty } from '../game/categories'
import type { Card, Turn } from '../game/game'

export type LinkedTurn =
  | { phase: 'waiting' }
  | { phase: 'roulette'; category: Category; difficulty: Difficulty }
  | { phase: 'snippet'; category: Category; difficulty: Difficulty }
  | { phase: 'reveal'; category: Category; difficulty: Difficulty; card: Card }

type StoredTurn =
  | { phase: 'waiting' }
  | {
      phase: 'roulette' | 'snippet'
      categoryId: string
      difficulty: Difficulty
    }
  | { phase: 'reveal'; categoryId: string; difficulty: Difficulty; card: Card }

export function storedTurnOf(turn: Turn, difficulty: Difficulty): StoredTurn {
  switch (turn.phase) {
    case 'spinning':
      return { phase: 'roulette', categoryId: turn.category.id, difficulty }
    case 'countdown':
    case 'playing':
      return { phase: 'snippet', categoryId: turn.category.id, difficulty }
    case 'revealed': {
      const { artist, year, title } = turn.card
      return {
        phase: 'reveal',
        categoryId: turn.category.id,
        difficulty,
        card: { artist, year, title },
      }
    }
    default:
      return { phase: 'waiting' }
  }
}

export function linkedTurnOf(stored: unknown): LinkedTurn {
  if (typeof stored !== 'object' || stored === null) return { phase: 'waiting' }
  const { phase, categoryId, difficulty, card } = stored as Record<string, unknown>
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
  if (typeof value !== 'object' || value === null) return false
  const { artist, year, title } = value as Record<string, unknown>
  return typeof artist === 'string' && typeof year === 'number' && typeof title === 'string'
}
