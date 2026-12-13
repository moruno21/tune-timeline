import type { PhoneTurn } from './phone/phone-turn'

type Stage = PhoneTurn['stage']

export function startsNewTurn(previous: Stage, next: Stage): boolean {
  return previous !== next && next === 'roulette'
}
