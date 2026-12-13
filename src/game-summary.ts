import type { DecadeChoice } from './game/draw-pile'

export function summarizeDecks(names: string[]): string {
  if (names.length === 0) return 'Ninguno'
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} y ${names[1]}`
  return `${names[0]}, ${names[1]} y ${names.length - 2} más`
}

export function summarizeDecades(choices: DecadeChoice[]): string {
  const allowed = choices.filter((choice) => choice.allowed).map((choice) => choice.decade)
  if (allowed.length === 0) return 'Ninguna'
  const first = Math.min(...allowed)
  const last = Math.max(...allowed)
  return first === last ? decadeLabel(first) : `${decadeLabel(first)} – ${decadeLabel(last)}`
}

export function decadeLabel(decade: number): string {
  return decade < 2000 ? `${decade % 100}s` : `${decade}s`
}
