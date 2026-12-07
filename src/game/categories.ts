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

export type Difficulty = 'beginners' | 'experts'

export const CATEGORIES_BY_DIFFICULTY: Record<Difficulty, readonly Category[]> = {
  beginners: [
    { id: 'solo-or-group', label: '¿Solista o grupo?' },
    { id: 'before-2000', label: '¿Antes del 2000?' },
    { id: 'year-within-4', label: 'Año ±4' },
    { id: 'decade', label: 'Década' },
    { id: 'year-within-2', label: 'Año ±2' },
  ],
  experts: [
    { id: 'title', label: 'Título' },
    { id: 'exact-year', label: 'Año exacto' },
    { id: 'artist', label: 'Artista' },
    { id: 'decade', label: 'Década' },
    { id: 'year-within-3', label: 'Año ±3' },
  ],
}
