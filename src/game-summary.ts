import type { Difficulty } from './game/categories'
import type { DeckChoice, DecadeChoice } from './game/draw-pile'
import type { GameSettings } from './game/game-settings'

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  beginners: 'Principiantes',
  experts: 'Expertos',
}

export type GameSettingsSummary = { difficulty: string; decks: string; decades: string }

export function summarizeGameSettings(
  settings: GameSettings,
  decks: readonly Pick<DeckChoice, 'id' | 'name'>[],
): GameSettingsSummary {
  const names = decks.filter(({ id }) => settings.selectedDeckIds.includes(id)).map(({ name }) => name)
  return {
    difficulty: DIFFICULTY_LABELS[settings.difficulty],
    decks: summarizeDecks(names),
    decades: summarizeAllowedDecades(settings.allowedDecades),
  }
}

export function summarizeDecks(names: string[]): string {
  if (names.length === 0) return 'Ninguno'
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} y ${names[1]}`
  return `${names[0]}, ${names[1]} y ${names.length - 2} más`
}

export function summarizeDecades(choices: DecadeChoice[]): string {
  return summarizeAllowedDecades(choices.filter((choice) => choice.allowed).map((choice) => choice.decade))
}

function summarizeAllowedDecades(allowed: readonly number[]): string {
  if (allowed.length === 0) return 'Ninguna'
  const first = Math.min(...allowed)
  const last = Math.max(...allowed)
  return first === last ? decadeLabel(first) : `${decadeLabel(first)} – ${decadeLabel(last)}`
}

export function decadeLabel(decade: number): string {
  return decade < 2000 ? `${decade % 100}s` : `${decade}s`
}
