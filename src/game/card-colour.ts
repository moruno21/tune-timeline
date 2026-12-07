export type CardColour = 'gold' | 'yellow' | 'orange' | 'pink' | 'violet' | 'blue' | 'green' | 'teal'

export type Ink = 'dark' | 'light'

export const CARD_COLOURS: Record<CardColour, string> = {
  gold: '#f5c542',
  yellow: '#ffe14d',
  orange: '#ff9f1c',
  pink: '#ff3b5c',
  violet: '#c04bff',
  blue: '#2d9cff',
  green: '#2ecc71',
  teal: '#00d1c1',
}

const DARK_INK = '#12082e'
const LIGHT_INK = '#ffffff'

const COLOURS_FROM_1960S: CardColour[] = ['yellow', 'orange', 'pink', 'violet', 'blue', 'green', 'teal']

export function cardColour(year: number): CardColour {
  if (year < 1960) return 'gold'
  const decadesSince1960 = Math.floor((year - 1960) / 10)
  return COLOURS_FROM_1960S[Math.min(decadesSince1960, COLOURS_FROM_1960S.length - 1)]
}

export function cardInk(colour: CardColour): Ink {
  return inkOn(CARD_COLOURS[colour])
}

export function inkOn(hex: string): Ink {
  const background = relativeLuminance(hex)
  return contrast(background, relativeLuminance(DARK_INK)) >= contrast(background, relativeLuminance(LIGHT_INK))
    ? 'dark'
    : 'light'
}

function relativeLuminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((start) => linearChannel(parseInt(hex.slice(start, start + 2), 16) / 255))
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function linearChannel(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

function contrast(first: number, second: number): number {
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}
