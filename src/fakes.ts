import type { IncludedDeck, Song } from './game/deck'
import type { Clock, HttpTransport, KeyValueStorage, RandomSource } from './dependencies'
import {
  createDrawPile,
  type DrawPile,
  type DrawPileDependencies,
  type SnippetFinder,
  type SnippetLookup,
} from './game/draw-pile'
import { startGame, type Game, type GameDependencies } from './game/game'
import { snapshotSettings, type GameSettings } from './game/game-settings'
import { createPreferences, type PreferencesState } from './game/preferences'

export class FakeTransport implements HttpTransport {
  private readonly responses = new Map<string, unknown>()
  private readonly failures = new Set<string>()
  readonly requests: string[] = []

  respond(url: string, body: unknown): void {
    this.failures.delete(url)
    this.responses.set(url, body)
  }

  fail(url: string): void {
    this.failures.add(url)
  }

  async getJson(url: string): Promise<unknown> {
    return this.recorded(url)
  }

  async getJsonp(url: string): Promise<unknown> {
    return this.recorded(url)
  }

  private recorded(url: string): unknown {
    this.requests.push(url)
    if (this.failures.has(url)) throw new Error(`Network failure for ${url}`)
    if (!this.responses.has(url)) throw new Error(`No recorded response for ${url}`)
    return this.responses.get(url)
  }
}

export class FakeSnippetFinder implements SnippetFinder {
  private readonly lookups = new Map<string, SnippetLookup>()
  readonly lookedUpTitles: string[] = []

  found(title: string, snippetUrl: string): this {
    this.lookups.set(title, { kind: 'found', snippetUrl })
    return this
  }

  missing(title: string): this {
    this.lookups.set(title, { kind: 'missing' })
    return this
  }

  unreachable(title: string): this {
    this.lookups.set(title, { kind: 'unreachable' })
    return this
  }

  async find(song: Song): Promise<SnippetLookup> {
    this.lookedUpTitles.push(song.title)
    return this.lookups.get(song.title) ?? { kind: 'unreachable' }
  }
}

export class InMemoryStorage implements KeyValueStorage {
  private readonly values = new Map<string, string>()

  get(key: string): string | null {
    return this.values.get(key) ?? null
  }

  set(key: string, value: string): void {
    this.values.set(key, value)
  }

  remove(key: string): void {
    this.values.delete(key)
  }

  storedValues(): string[] {
    return [...this.values.values()]
  }
}

export const fixedRandom =
  (...values: number[]): RandomSource =>
  () =>
    values.length > 1 ? (values.shift() as number) : values[0]

export class FakeClock implements Clock {
  private now = 0
  private readonly timers: { dueAt: number; resolve: () => void }[] = []

  wait(milliseconds: number): Promise<void> {
    return new Promise((resolve) => this.timers.push({ dueAt: this.now + milliseconds, resolve }))
  }

  async run(milliseconds: number): Promise<void> {
    const target = this.now + milliseconds
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      const dueAt = Math.min(...this.timers.map((timer) => timer.dueAt))
      if (dueAt > target) break
      this.advance(dueAt - this.now)
    }
    this.now = target
  }

  advance(milliseconds: number): void {
    this.now += milliseconds
    for (const timer of this.timers.filter((timer) => timer.dueAt <= this.now)) {
      this.timers.splice(this.timers.indexOf(timer), 1)
      timer.resolve()
    }
  }
}

export const singleIncludedDeck = (csv: string): IncludedDeck[] => [{ id: 'deck', name: 'Mazo', csv }]

export const gameSettings = (overrides: Partial<GameSettings> = {}): GameSettings =>
  Object.freeze({ difficulty: 'beginners', linked: false, selectedDeckIds: [], allowedDecades: [], ...overrides })

export function startPhoneGame(
  dependencies: DrawPileDependencies & GameDependencies,
  preferenceChanges: Partial<PreferencesState> = {},
  drawPile: DrawPile = createDrawPile(dependencies),
): Game {
  const preferences = createPreferences(dependencies)
  if (preferenceChanges.difficulty !== undefined) preferences.setDifficulty(preferenceChanges.difficulty)
  if (preferenceChanges.linked !== undefined) preferences.setLinked(preferenceChanges.linked)
  const game = startGame(snapshotSettings(preferences, drawPile), drawPile, dependencies)
  if (game === undefined) throw new Error('The Draw pile allows no Song to start a Game')
  return game
}
