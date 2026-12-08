export type CategoryId =
  | 'solo-or-group'
  | 'before-2000'
  | 'year-within-4'
  | 'decade'
  | 'year-within-2'
  | 'title'
  | 'exact-year'
  | 'artist'
  | 'year-within-3'

export type Category = { id: CategoryId; label: string }

export type CategoryColour = 'pink' | 'blue' | 'yellow' | 'green' | 'purple'

export type Difficulty = 'beginners' | 'experts'

export const CATEGORIES_BY_DIFFICULTY: Record<Difficulty, readonly Category[]> = {
  beginners: [
    { id: 'before-2000', label: '¿Antes del 2000?' },
    { id: 'year-within-4', label: 'Año ±4' },
    { id: 'solo-or-group', label: '¿Solista o grupo?' },
    { id: 'decade', label: 'Década' },
    { id: 'year-within-2', label: 'Año ±2' },
  ],
  experts: [
    { id: 'exact-year', label: 'Año exacto' },
    { id: 'year-within-3', label: 'Año ±3' },
    { id: 'title', label: 'Título' },
    { id: 'decade', label: 'Década' },
    { id: 'artist', label: 'Artista' },
  ],
}

const CATEGORY_COLOURS: Record<CategoryId, CategoryColour> = {
  'before-2000': 'pink',
  'year-within-4': 'yellow',
  'solo-or-group': 'green',
  decade: 'purple',
  'year-within-2': 'blue',
  'exact-year': 'pink',
  'year-within-3': 'blue',
  title: 'green',
  artist: 'yellow',
}

export function categoryColour(id: CategoryId): CategoryColour {
  return CATEGORY_COLOURS[id]
}
