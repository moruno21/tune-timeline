import { CATEGORIES_BY_DIFFICULTY, type Category, type Difficulty } from './categories'
import type { IncludedDeck, RejectedRow, Song } from './deck'
import type { Clock, HttpTransport, KeyValueStorage, RandomSource } from './dependencies'
import { createDrawPile, type Card, type DecadeChoice, type DeckChoice, type DrawPile } from './draw-pile'

export { IMPORTED_DECK_ID, type Card, type DecadeChoice, type DeckChoice } from './draw-pile'

export type Playback = 'running' | 'paused' | 'ended'

export type Turn =
  | { phase: 'idle' }
  | { phase: 'spinning'; category: Category }
  | { phase: 'countdown'; category: Category }
  | { phase: 'playing'; category: Category; snippetUrl: string; playback: Playback; take: number }
  | { phase: 'revealed'; category: Category; card: Card }
  | { phase: 'exhausted' }
  | { phase: 'offline' }

export type GameDependencies = {
  includedDecks: IncludedDeck[]
  transport: HttpTransport
  storage: KeyValueStorage
  random: RandomSource
  clock: Clock
}

const SPIN_MILLISECONDS = 3000
const COUNTDOWN_MILLISECONDS = 3000
const DIFFICULTY_KEY = 'temazo.difficulty'
const LINKED_KEY = 'temazo.linked'

export function createGame(dependencies: GameDependencies, drawPile: DrawPile = createDrawPile(dependencies)): Game {
  return new Game(dependencies, drawPile)
}

export class Game {
  private currentTurn: Turn = { phase: 'idle' }
  private currentSong: Song | undefined
  private readonly listeners = new Set<(turn: Turn) => void>()
  private turnsStarted = 0

  constructor(
    private readonly dependencies: GameDependencies,
    private readonly drawPile: DrawPile,
  ) {}

  get rejectedRows(): RejectedRow[] {
    return this.drawPile.state.rejectedRows
  }

  get decks(): DeckChoice[] {
    return this.drawPile.state.decks.map(({ id, name, selected }) => ({ id, name, selected }))
  }

  deckSongCount(deckId: string): number {
    return this.drawPile.state.decks.find(({ id }) => id === deckId)?.songCount ?? 0
  }

  setDeckSelected(deckId: string, selected: boolean): void {
    this.drawPile.setDeckSelected(deckId, selected)
  }

  get decades(): DecadeChoice[] {
    return this.drawPile.state.decades
  }

  setDecadeAllowed(decade: number, allowed: boolean): void {
    this.drawPile.setDecadeAllowed(decade, allowed)
  }

  get allowedSongCount(): number {
    return this.drawPile.state.songCount
  }

  get turn(): Turn {
    return this.currentTurn
  }

  get difficulty(): Difficulty {
    const stored = this.dependencies.storage.get(DIFFICULTY_KEY)
    return stored === 'experts' ? 'experts' : 'beginners'
  }

  setDifficulty(difficulty: Difficulty): void {
    this.dependencies.storage.set(DIFFICULTY_KEY, difficulty)
  }

  get linked(): boolean {
    return this.dependencies.storage.get(LINKED_KEY) === 'true'
  }

  setLinked(linked: boolean): void {
    if (this.currentTurn.phase !== 'idle') return
    this.dependencies.storage.set(LINKED_KEY, String(linked))
  }

  get silentSongs(): Card[] {
    return this.drawPile.state.silentSongs
  }

  subscribe(listener: (turn: Turn) => void): () => void {
    this.listeners.add(listener)
    listener(this.currentTurn)
    return () => this.listeners.delete(listener)
  }

  async nextSong(): Promise<void> {
    const { phase } = this.currentTurn
    if (phase === 'spinning' || phase === 'countdown' || phase === 'exhausted') return
    await this.startTurn()
  }

  private async startTurn(): Promise<void> {
    if (this.allowedSongCount === 0) return
    if (!this.drawPile.hasNextSong()) {
      this.update({ phase: 'exhausted' })
      return
    }
    const turnNumber = ++this.turnsStarted
    const category = this.pickCategory()
    this.update({ phase: 'spinning', category })
    const pendingNext = this.drawPile.takeNext()
    await this.dependencies.clock.wait(SPIN_MILLISECONDS)
    if (turnNumber !== this.turnsStarted) return
    this.update({ phase: 'countdown', category })
    const [next] = await Promise.all([pendingNext, this.dependencies.clock.wait(COUNTDOWN_MILLISECONDS)])
    if (turnNumber !== this.turnsStarted) return
    if (!next) {
      this.update({ phase: 'offline' })
      return
    }
    if (next.kind === 'exhausted') {
      this.update({ phase: 'exhausted' })
      return
    }
    this.currentSong = next.song
    this.update({ phase: 'playing', category, snippetUrl: next.snippetUrl, playback: 'running', take: 1 })
  }

  private pickCategory(): Category {
    const categories = CATEGORIES_BY_DIFFICULTY[this.difficulty]
    return categories[Math.floor(this.dependencies.random() * categories.length)]
  }

  pause(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'paused' })
  }

  resume(): void {
    if (this.currentTurn.phase !== 'playing' || this.currentTurn.playback !== 'paused') return
    this.update({ ...this.currentTurn, playback: 'running' })
  }

  replay(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'running', take: this.currentTurn.take + 1 })
  }

  reveal(): void {
    if (this.currentTurn.phase !== 'playing' || !this.currentSong) return
    const { id, artist, year, title } = this.currentSong
    this.drawPile.markDrawn(id)
    this.update({ phase: 'revealed', category: this.currentTurn.category, card: { artist, year, title } })
    this.drawPile.prepareNext()
  }

  leave(): void {
    if (this.currentTurn.phase === 'idle') return
    this.turnsStarted++
    this.update({ phase: 'idle' })
  }

  async reshuffle(): Promise<void> {
    this.drawPile.reshuffle()
    if (this.currentTurn.phase === 'exhausted') await this.startTurn()
  }

  importDeck(deckCsv: string, fileName: string): boolean {
    if (!this.drawPile.importDeck(deckCsv, fileName)) return false
    if (this.currentTurn.phase === 'exhausted') this.update({ phase: 'idle' })
    return true
  }

  removeImportedDeck(): void {
    this.drawPile.removeImportedDeck()
  }

  snippetEnded(): void {
    if (this.currentTurn.phase !== 'playing') return
    this.update({ ...this.currentTurn, playback: 'ended' })
  }

  private update(turn: Turn): void {
    this.currentTurn = turn
    for (const listener of this.listeners) listener(turn)
  }
}
