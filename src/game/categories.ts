export type CategoryId = 'solo-or-group' | 'before-2000' | 'year-within-4' | 'decade' | 'year-within-2'

export type Category = { id: CategoryId; label: string }

export const BEGINNERS_CATEGORIES: readonly Category[] = [
  { id: 'solo-or-group', label: '¿Solista o grupo?' },
  { id: 'before-2000', label: '¿Antes del 2000?' },
  { id: 'year-within-4', label: 'Año ±4' },
  { id: 'decade', label: 'Década' },
  { id: 'year-within-2', label: 'Año ±2' },
]
