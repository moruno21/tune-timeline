export type CardColour = 'gold' | 'yellow' | 'orange' | 'pink' | 'violet' | 'blue' | 'green' | 'teal'

const COLOURS_FROM_1960S: CardColour[] = ['yellow', 'orange', 'pink', 'violet', 'blue', 'green', 'teal']

export function cardColour(year: number): CardColour {
  if (year < 1960) return 'gold'
  const decadesSince1960 = Math.floor((year - 1960) / 10)
  return COLOURS_FROM_1960S[Math.min(decadesSince1960, COLOURS_FROM_1960S.length - 1)]
}
