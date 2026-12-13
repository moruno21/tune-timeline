import { createBoard, type Board } from '../board/board'
import { createDrawPile, type DrawPile, type DrawPileDependencies } from '../game/draw-pile'
import { startGame, type Game, type GameDependencies } from '../game/game'
import { snapshotSettings, type GameSettings } from '../game/game-settings'
import { createPreferences, type Preferences } from '../game/preferences'
import {
  hostIfLinked,
  joinLinkedGame,
  type JoinResult,
  type LinkedGuest,
  type LinkedHost,
  type LinkedPlayer,
  type PlayerGuess,
} from '../linked/linked-game'
import type { LinkedGameStore } from '../linked/linked-game-store'
import { forgetLinkedSession, rememberLinkedSession, resumeLinkedGame } from '../linked/linked-resume'
import { markTurnOnBoard, phoneTurnOfGame, phoneTurnOfLinked, type PhoneTurn } from './phone-turn'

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
  | { kind: 'resuming' }
  | { kind: 'home'; starting: boolean; hostingFailed: boolean }
  | { kind: 'lobby'; joinCode: string; players: LinkedPlayer[]; settings: GameSettings; connected: boolean }
  | { kind: 'playing'; role: 'alone'; turn: PhoneTurn; turnMarking: PhoneTurnMarking | undefined }
  | {
      kind: 'playing'
      role: 'host' | 'guest'
      joinCode: string
      turn: PhoneTurn
      players: LinkedPlayer[]
      guesses: PlayerGuess[]
      bingoCaller: string | undefined
      connected: boolean
      turnMarking: PhoneTurnMarking | undefined
    }

type Hosting = {
  host: LinkedHost
  settings: GameSettings
  started: boolean
  players: LinkedPlayer[]
  guesses: PlayerGuess[]
  bingoCaller: string | undefined
  connected: boolean
  stopFollowingPlayers: () => void
  stopMirroring: (() => void) | undefined
}

type Following = {
  guest: LinkedGuest
  players: LinkedPlayer[]
  guesses: PlayerGuess[]
  bingoCaller: string | undefined
  connected: boolean
  stop: () => void
}

const RESUMING: PhoneState = { kind: 'resuming' }
const HOME: PhoneState = { kind: 'home', starting: false, hostingFailed: false }
const WAITING: PhoneTurn = { stage: 'waiting' }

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
  private current: PhoneState = RESUMING
  private readonly listeners = new Set<(state: PhoneState) => void>()
  private game: Game | undefined
  private turn: PhoneTurn = WAITING
  private hosting: Hosting | undefined
  private following: Following | undefined
  private stopFollowingGame: (() => void) | undefined
  private markingTurn = false

  constructor(private readonly dependencies: PhoneDependencies) {
    this.drawPile = createDrawPile(dependencies)
    this.preferences = createPreferences(dependencies)
    this.board = createBoard(dependencies)
    this.board.subscribe(() => this.boardChanged())
    void this.resumeRemembered()
  }

  get state(): PhoneState {
    return this.current
  }

  subscribe(listener: (state: PhoneState) => void): () => void {
    this.listeners.add(listener)
    listener(this.current)
    return () => this.listeners.delete(listener)
  }

  async start(): Promise<void> {
    if (this.current.kind !== 'home' || this.current.starting) return
    this.update({ kind: 'home', starting: true, hostingFailed: false })
    const settings = snapshotSettings(this.preferences, this.drawPile)
    const { connect, random, now } = this.dependencies
    let host: LinkedHost | undefined
    try {
      host = await hostIfLinked({ settings, connect, random, now })
    } catch {
      this.update({ kind: 'home', starting: false, hostingFailed: true })
      return
    }
    this.update(HOME)
    if (host === undefined) this.playAlone(settings)
    else this.host(host, settings, false)
  }

  async join(joinCode: string, name: string): Promise<JoinResult> {
    const result = await joinLinkedGame({ store: await this.dependencies.connect(), board: this.board, joinCode, name })
    if (result.outcome === 'joined' && !this.follow(result.guest)) void result.guest.leave().catch(() => {})
    return result
  }

  nameHost(name: string): void {
    void this.hosting?.host.setName(name).catch(() => {})
  }

  startHostedGame(name?: string): void {
    const { hosting, game } = this
    if (hosting === undefined || game === undefined || hosting.stopMirroring !== undefined) return
    if (name !== undefined) this.nameHost(name)
    hosting.started = true
    hosting.stopMirroring = hosting.host.mirror(game)
    this.publish()
    void game.nextSong()
  }

  leave(): void {
    const { following } = this
    this.returnHome()
    void following?.guest.leave().catch(() => {})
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

  private async resumeRemembered(): Promise<void> {
    const { storage, connect } = this.dependencies
    const resumed = await resumeLinkedGame({ storage, connect }).catch(() => undefined)
    if (this.current.kind !== 'resuming') {
      void resumed?.session.leave().catch(() => {})
      return
    }
    if (resumed?.role === 'host')
      this.host(resumed.session, { ...snapshotSettings(this.preferences, this.drawPile), linked: true }, resumed.started)
    if (resumed?.role === 'guest') this.follow(resumed.session)
    if (this.current.kind === 'resuming') this.update(HOME)
  }

  private returnHome(): void {
    if (this.current.kind === 'home' || this.current.kind === 'resuming') return
    const { game, stopFollowingGame, hosting, following } = this
    this.game = undefined
    this.stopFollowingGame = undefined
    this.hosting = undefined
    this.following = undefined
    this.turn = WAITING
    this.update(HOME)
    following?.stop()
    this.board.turnMarking?.close()
    game?.leave()
    stopFollowingGame?.()
    if (hosting !== undefined) {
      hosting.stopMirroring?.()
      forgetLinkedSession(this.dependencies.storage)
      hosting.stopFollowingPlayers()
      void hosting.host.leave().catch(() => {})
    }
    if (following !== undefined) forgetLinkedSession(this.dependencies.storage)
  }

  private follow(guest: LinkedGuest): boolean {
    const { kind } = this.current
    if (kind !== 'resuming' && (kind !== 'home' || this.current.starting)) return false
    rememberLinkedSession(this.dependencies.storage, guest)
    const following: Following = {
      guest,
      players: [],
      guesses: [],
      bingoCaller: undefined,
      connected: true,
      stop: () => {},
    }
    this.following = following
    const followed = (change: Partial<Following>) => {
      Object.assign(following, change)
      if (this.following === following) this.publish()
    }
    const stops = [
      guest.subscribePlayers((players) => followed({ players })),
      guest.subscribeBingo((bingoCaller) => followed({ bingoCaller })),
      guest.subscribeConnection((connected) => followed({ connected })),
      guest.callBingos(this.board),
      guest.subscribeGuesses((guesses) => followed({ guesses })),
      guest.shareGuess(this.board),
      guest.subscribeTurn((turn) => {
        if (this.following === following) this.showTurn(phoneTurnOfLinked(turn))
      }),
      guest.onEnded(() => {
        if (this.following === following) this.returnHome()
      }),
    ]
    following.stop = () => stops.forEach((stop) => stop())
    this.publish()
    return true
  }

  private playAlone(settings: GameSettings): void {
    if (this.followGame(settings)) this.publish()
  }

  private host(host: LinkedHost, settings: GameSettings, started: boolean): void {
    const hosting: Hosting = {
      host,
      settings,
      started,
      players: [],
      guesses: [],
      bingoCaller: undefined,
      connected: true,
      stopFollowingPlayers: () => {},
      stopMirroring: undefined,
    }
    this.hosting = hosting
    if (!this.followGame(settings)) {
      this.hosting = undefined
      void host.leave().catch(() => {})
      return
    }
    rememberLinkedSession(this.dependencies.storage, host)
    const followed = (change: Partial<Hosting>) => {
      Object.assign(hosting, change)
      if (this.hosting === hosting) this.publish()
    }
    const stops = [
      host.subscribePlayers((players) => followed({ players })),
      host.subscribeBingo((bingoCaller) => followed({ bingoCaller })),
      host.subscribeConnection((connected) => followed({ connected })),
      host.callBingos(this.board),
      host.subscribeGuesses((guesses) => followed({ guesses })),
      host.shareGuess(this.board),
    ]
    hosting.stopFollowingPlayers = () => stops.forEach((stop) => stop())
    this.publish()
  }

  private followGame(settings: GameSettings): boolean {
    const game = startGame(settings, this.drawPile, this.dependencies)
    if (game === undefined) return false
    this.game = game
    this.stopFollowingGame = game.subscribe((next) => this.showTurn(phoneTurnOfGame(next, settings.difficulty)))
    return true
  }

  private showTurn(turn: PhoneTurn): void {
    this.turn = turn
    this.markingTurn = true
    try {
      markTurnOnBoard(this.board, turn)
    } finally {
      this.markingTurn = false
    }
    this.publish()
  }

  private boardChanged(): void {
    if (this.current.kind !== 'playing' || this.markingTurn) return
    this.publish()
  }

  private publish(): void {
    const { hosting, following, turn } = this
    const turnMarking = turnMarkingOf(this.board)
    if (following !== undefined) {
      const { guest, players, guesses, bingoCaller, connected } = following
      this.update({
        kind: 'playing',
        role: 'guest',
        joinCode: guest.joinCode,
        turn,
        players,
        guesses,
        bingoCaller,
        connected,
        turnMarking,
      })
      return
    }
    if (hosting === undefined) {
      if (this.game !== undefined) this.update({ kind: 'playing', role: 'alone', turn, turnMarking })
      return
    }
    const { host, settings, started, players, guesses, bingoCaller, connected } = hosting
    if (!started) {
      this.update({ kind: 'lobby', joinCode: host.joinCode, players, settings, connected })
      return
    }
    this.update({
      kind: 'playing',
      role: 'host',
      joinCode: host.joinCode,
      turn,
      players,
      guesses,
      bingoCaller,
      connected,
      turnMarking,
    })
  }

  private update(state: PhoneState): void {
    this.current = state
    for (const listener of this.listeners) listener(state)
  }
}
