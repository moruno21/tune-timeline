import type { LinkedTurn } from './linked/linked-turn'
import type { PhoneTurn } from './phone/phone-turn'

export type TurnPhase = PhoneTurn['stage'] | LinkedTurn['phase']

const NEW_TURN_PHASES: readonly TurnPhase[] = ['roulette']

export function startsNewTurn(previous: TurnPhase, next: TurnPhase): boolean {
  return previous !== next && NEW_TURN_PHASES.includes(next)
}
