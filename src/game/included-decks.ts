import type { IncludedDeck } from './deck'

const INCLUDED_DECK_NAMES: { id: string; name: string }[] = [
  { id: 'pop-internacional', name: 'Pop internacional' },
  { id: 'pop-espanol', name: 'Pop español' },
  { id: 'reggaeton-urbano-latino', name: 'Reggaetón y urbano latino' },
  { id: 'rock', name: 'Rock' },
  { id: 'hip-hop-rnb', name: 'Hip-hop y R&B' },
  { id: 'dance-electronica', name: 'Dance y electrónica' },
  { id: 'latino-clasico', name: 'Latino clásico' },
  { id: 'verano-fiesta', name: 'Canciones del verano / fiesta' },
]

export const INCLUDED_DECK_FILES = import.meta.glob<string>('./decks/*.csv', { query: '?raw', import: 'default', eager: true })

export const INCLUDED_DECKS: IncludedDeck[] = INCLUDED_DECK_NAMES.flatMap(({ id, name }) => {
  const csv = INCLUDED_DECK_FILES[`./decks/${id}.csv`]
  return csv === undefined ? [] : [{ id, name, csv }]
})
