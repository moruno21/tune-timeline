import type { Difficulty } from './categories'
import type { DrawPile } from './draw-pile'
import type { Preferences } from './preferences'

export type GameSettings = Readonly<{
  difficulty: Difficulty
  linked: boolean
  selectedDeckIds: readonly string[]
  allowedDecades: readonly number[]
}>

export function snapshotSettings(
  preferences: Pick<Preferences, 'state'>,
  drawPile: Pick<DrawPile, 'state'>,
): GameSettings {
  const { difficulty, linked } = preferences.state
  const { decks, decades } = drawPile.state
  return Object.freeze({
    difficulty,
    linked,
    selectedDeckIds: Object.freeze(decks.filter(({ selected }) => selected).map(({ id }) => id)),
    allowedDecades: Object.freeze(decades.filter(({ allowed }) => allowed).map(({ decade }) => decade)),
  })
}
