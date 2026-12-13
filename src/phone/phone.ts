import { createBoard, type Board } from '../board/board'
import { createDrawPile, type DrawPile, type DrawPileDependencies } from '../game/draw-pile'
import { startGame, type Game, type GameDependencies } from '../game/game'
import { snapshotSettings, type GameSettings } from '../game/game-settings'
import { createPreferences, type Preferences } from '../game/preferences'
import { hostIfLinked, type LinkedHost } from '../linked/linked-game'
import type { LinkedGameStore } from '../linked/linked-game-store'
import { markTurnOnBoard, phoneTurnOfGame, type PhoneTurn } from './phone-turn'

export type PhoneDependencies = DrawPileDependencies &
  GameDependencies & {
    connect: () => Promise<LinkedGameStore>
    now: () => number
  }

export type PhoneTurnMarking = {
  fromPreviousTurn: boolean
  awaitingGuess: boolean
  markable: number[]
  markedIndex: number | undefined
  hasFreeSquare: boolean
}

export type PhoneState =
  | { kind: 'home'; starting: boolean; hostingFailed: boolean }
  | { kind: 'playing'; role: 'alone'; turn: PhoneTurn; turnMarking: PhoneTurnMarking | undefined }

export type HostedStart = { host: LinkedHost; settings: GameSettings }

const HOME: PhoneState = { kind: 'home', starting: false, hostingFailed: false }

export function createPhone(dependencies: PhoneDependencies): Phone {
  return new Phone(dependencies)
}

export function turnMarkingOf(board: Board): PhoneTurnMarking | undefined {
  const marking = board.turnMarking
  if (marking === undefined || (marking.fromPreviousTurn && marking.markableIndices.length === 0)) return undefined
  return {
    fromPreviousTurn: marking.fromPreviousTurn,
    awaitingGuess: marking.awaitingGuess !== undefined,
    markable: marking.markableIndices,
    markedIndex: marking.markedIndex,
    hasFreeSquare: marking.hasFreeSquare,
  }
}

export class Phone {
  readonly drawPile: DrawPile
  readonly preferences: Preferences
  readonly board: Board
  private current: PhoneState = HOME
  private readonly listeners = new Set<(state: PhoneState) => void>()
  private game: Game | undefined
  private stopFollowingGame: (() => void) | undefined
  private markingTurn = false

  constructor(private readonly dependencies: PhoneDependencies) {
    this.drawPile = createDrawPile(dependencies)
    this.preferences = createPreferences(dependencies)
    this.board = createBoard(dependencies)
    this.board.subscribe(() => this.boardChanged())
  }

  get state(): PhoneState {
    return this.current
  }

  subscribe(listener: (state: PhoneState) => void): () => void {
    this.listeners.add(listener)
    listener(this.current)
    return () => this.listeners.delete(listener)
  }

  async start(): Promise<HostedStart | undefined> {
    if (this.current.kind !== 'home' || this.current.starting) return undefined
    this.update({ kind: 'home', starting: true, hostingFailed: false })
    const settings = snapshotSettings(this.preferences, this.drawPile)
    const { connect, random, now } = this.dependencies
    try {
      const host = await hostIfLinked({ settings, connect, random, now })
      this.update(HOME)
      if (host !== undefined) return { host, settings }
      this.playAlone(settings)
    } catch {
      this.update({ kind: 'home', starting: false, hostingFailed: true })
    }
    return undefined
  }

  leave(): void {
    if (this.current.kind !== 'playing') return
    this.game?.leave()
    this.stopFollowingGame?.()
    this.stopFollowingGame = undefined
    this.game = undefined
    this.update(HOME)
    this.board.turnMarking?.close()
  }

  async nextSong(): Promise<void> {
    await this.game?.nextSong()
  }

  reveal(): void {
    this.game?.reveal()
  }

  pause(): void {
    this.game?.pause()
  }

  resume(): void {
    this.game?.resume()
  }

  replay(): void {
    this.game?.replay()
  }

  async reshuffle(): Promise<void> {
    await this.game?.reshuffle()
  }

  snippetEnded(): void {
    this.game?.snippetEnded()
  }

  private playAlone(settings: GameSettings): void {
    const game = startGame(settings, this.drawPile, this.dependencies)
    if (game === undefined) return
    this.game = game
    this.stopFollowingGame = game.subscribe((next) => {
      const turn = phoneTurnOfGame(next, settings.difficulty)
      this.markingTurn = true
      try {
        markTurnOnBoard(this.board, turn)
      } finally {
        this.markingTurn = false
      }
      this.update({ kind: 'playing', role: 'alone', turn, turnMarking: turnMarkingOf(this.board) })
    })
  }

  private boardChanged(): void {
    if (this.current.kind !== 'playing' || this.markingTurn) return
    this.update({ ...this.current, turnMarking: turnMarkingOf(this.board) })
  }

  private update(state: PhoneState): void {
    this.current = state
    for (const listener of this.listeners) listener(state)
  }
}
