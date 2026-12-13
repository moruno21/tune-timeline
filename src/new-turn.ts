import type { Turn } from './game/game'
import type { LinkedTurn } from './linked/linked-turn'

export type TurnPhase = Turn['phase'] | LinkedTurn['phase']

const NEW_TURN_PHASES: readonly TurnPhase[] = ['spinning', 'roulette']

export function startsNewTurn(previous: TurnPhase, next: TurnPhase): boolean {
  return previous !== next && NEW_TURN_PHASES.includes(next)
}
