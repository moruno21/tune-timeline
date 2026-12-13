import type { Difficulty } from './categories'
import type { KeyValueStorage } from '../dependencies'

export type PreferencesState = { difficulty: Difficulty; linked: boolean }

export type PreferencesDependencies = { storage: KeyValueStorage }

const DIFFICULTY_KEY = 'temazo.difficulty'
const LINKED_KEY = 'temazo.linked'

export function createPreferences(dependencies: PreferencesDependencies): Preferences {
  return new Preferences(dependencies)
}

export class Preferences {
  private readonly listeners = new Set<(state: PreferencesState) => void>()
  private currentState: PreferencesState

  constructor(private readonly dependencies: PreferencesDependencies) {
    this.currentState = this.load()
  }

  get state(): PreferencesState {
    return this.currentState
  }

  subscribe(listener: (state: PreferencesState) => void): () => void {
    this.listeners.add(listener)
    listener(this.currentState)
    return () => this.listeners.delete(listener)
  }

  setDifficulty(difficulty: Difficulty): void {
    this.dependencies.storage.set(DIFFICULTY_KEY, difficulty)
    this.changed()
  }

  setLinked(linked: boolean): void {
    this.dependencies.storage.set(LINKED_KEY, String(linked))
    this.changed()
  }

  private load(): PreferencesState {
    const { storage } = this.dependencies
    return {
      difficulty: storage.get(DIFFICULTY_KEY) === 'experts' ? 'experts' : 'beginners',
      linked: storage.get(LINKED_KEY) === 'true',
    }
  }

  private changed(): void {
    this.currentState = this.load()
    for (const listener of this.listeners) listener(this.currentState)
  }
}
