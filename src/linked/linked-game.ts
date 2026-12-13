import type { Board } from '../board/board'
import type { RandomSource } from '../game/dependencies'
import type { Game } from '../game/game'
import type { GameSettings } from '../game/game-settings'
import type { LinkedGameStore } from './linked-game-store'
import {
  bingoCallPath,
  encodeEnded,
  encodeGame,
  encodeGuess,
  encodePlayer,
  encodeTurn,
  endedPath,
  gamePath,
  gamesPath,
  guessPath,
  parseGame,
  parseGames,
  parseGuess,
  parseTurn,
  playerPath,
  turnPath,
  type LinkedGameSnapshot,
  type SharedGuess,
} from './linked-game-database'
import { linkedTurnOf, type LinkedTurn } from './linked-turn'

const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'
const JOIN_CODE_LENGTH = 4
const JOIN_CODE_PATTERN = new RegExp(`^[${JOIN_CODE_ALPHABET}]{${JOIN_CODE_LENGTH}}$`)
const JOIN_PARAMETER = 'unirse'
const LINKED_GAME_LIFETIME = 24 * 60 * 60 * 1000

export type LinkedPlayer = { name: string; host: boolean }

export type PlayerGuess = LinkedPlayer & { handedIn: boolean; text?: string; marked?: true }

export type HostDependencies = { store: LinkedGameStore; random: RandomSource; now: () => number }

export type JoinRequest = { store: LinkedGameStore; board: Board; joinCode: string; name: string }

export type JoinResult =
  | { outcome: 'joined'; guest: LinkedGuest }
  | { outcome: 'unknown-join-code' }
  | { outcome: 'needs-board' }

export type RejoinedLinkedGame =
  | { role: 'host'; session: LinkedHost; started: boolean }
  | { role: 'guest'; session: LinkedGuest }

export async function hostLinkedGame({ store, random, now }: HostDependencies): Promise<LinkedHost> {
  const createdAt = now()
  await deleteGamesCreatedBefore(store, createdAt - LINKED_GAME_LIFETIME).catch(() => {})
  for (;;) {
    const joinCode = generateJoinCode(random)
    if (await store.claim(gamePath(joinCode), encodeGame(store.uid, createdAt))) return new LinkedHost(store, joinCode)
  }
}

async function deleteGamesCreatedBefore(store: LinkedGameStore, cutoff: number): Promise<void> {
  const games = parseGames(await store.read(gamesPath()))
  await Promise.all(
    games
      .filter(({ game }) => game.createdAt !== undefined && game.createdAt < cutoff)
      .map(({ joinCode }) => store.write(gamePath(joinCode), null)),
  )
}

export async function hostIfLinked({
  settings,
  connect,
  random,
  now,
}: {
  settings: Pick<GameSettings, 'linked'>
  connect: () => Promise<LinkedGameStore>
  random: RandomSource
  now: () => number
}): Promise<LinkedHost | undefined> {
  return settings.linked ? hostLinkedGame({ store: await connect(), random, now }) : undefined
}

export async function joinLinkedGame({ store, board, joinCode, name }: JoinRequest): Promise<JoinResult> {
  const normalizedCode = normalizeJoinCode(joinCode)
  if (!JOIN_CODE_PATTERN.test(normalizedCode) || parseGame(await store.read(gamePath(normalizedCode))) === undefined)
    return { outcome: 'unknown-join-code' }
  if (!board.exists) return { outcome: 'needs-board' }
  const guest = new LinkedGuest(store, normalizedCode)
  await guest.setName(name)
  return { outcome: 'joined', guest }
}

export async function rejoinLinkedGame({
  store,
  role,
  joinCode,
}: {
  store: LinkedGameStore
  role: 'host' | 'guest'
  joinCode: string
}): Promise<RejoinedLinkedGame | undefined> {
  const game = parseGame(await store.read(gamePath(joinCode)))
  if (game === undefined || game.ended) return undefined
  if (role === 'host')
    return game.hostUid === store.uid
      ? { role, session: new LinkedHost(store, joinCode), started: game.started }
      : undefined
  return game.players.some(({ uid }) => uid === store.uid)
    ? { role, session: new LinkedGuest(store, joinCode) }
    : undefined
}

export function joinUrl(appUrl: string, joinCode: string): string {
  const url = new URL(appUrl)
  url.searchParams.set(JOIN_PARAMETER, joinCode)
  return url.toString()
}

export function joinCodeFromUrl(url: string): string | undefined {
  return new URL(url).searchParams.get(JOIN_PARAMETER) ?? undefined
}

function normalizeJoinCode(joinCode: string): string {
  return joinCode.replace(/\s+/g, '').toUpperCase()
}

abstract class LinkedPlayerSession {
  constructor(
    protected readonly store: LinkedGameStore,
    readonly joinCode: string,
  ) {}

  setName(name: string): Promise<void> {
    return this.store.write(this.ownPlayerPath, encodePlayer(name.trim()))
  }

  protected get ownPlayerPath(): string {
    return playerPath(this.joinCode, this.store.uid)
  }

  subscribePlayers(listener: (players: LinkedPlayer[]) => void): () => void {
    return this.store.subscribe(gamePath(this.joinCode), (game) =>
      listener(playersOf(parseGame(game)).map(({ name, host }) => ({ name, host }))),
    )
  }

  callBingos(board: Board): () => void {
    const bingoPath = bingoCallPath(this.joinCode, this.store.uid)
    let bingoLines: Set<string> | undefined
    let called = false
    const stopWatchingBoard = board.subscribe(({ bingoLines: current }) => {
      const keys = new Set(current.map((line) => line.join(',')))
      const hasNewLine = bingoLines !== undefined && [...keys].some((key) => !bingoLines?.has(key))
      bingoLines = keys
      if (hasNewLine && !called) {
        called = true
        void this.store.writeServerTime(bingoPath)
      } else if (keys.size === 0 && called) {
        called = false
        void this.store.write(bingoPath, null)
      }
    })
    return () => {
      stopWatchingBoard()
      if (called) void this.store.write(bingoPath, null)
    }
  }

  subscribeConnection(listener: (connected: boolean) => void): () => void {
    return this.store.subscribeConnection(listener)
  }

  shareGuess(board: Board): () => void {
    const ownGuessPath = guessPath(this.joinCode, this.store.uid)
    let turn: LinkedTurn = { phase: 'waiting' }
    let shared: string | undefined
    let revealed: SharedGuess | undefined
    let alreadyShared: SharedGuess | undefined
    const share = () => {
      const guess =
        turn.phase === 'reveal' ? revealedGuessOf(board, revealed ?? alreadyShared) : handedInGuessOf(board, turn)
      revealed = turn.phase === 'reveal' ? (guess ?? undefined) : undefined
      const stored = encodeGuess(guess)
      const serialized = JSON.stringify(stored)
      if (serialized === shared) return
      shared = serialized
      this.store.write(ownGuessPath, stored).catch(() => {
        if (shared === serialized) shared = undefined
      })
    }
    const stops = [
      this.store.subscribe(ownGuessPath, (stored) => {
        const guess = parseGuess(stored)
        alreadyShared = guess?.text !== undefined ? guess : undefined
      }),
      this.store.subscribe(turnPath(this.joinCode), (stored) => {
        turn = parseTurn(stored)
        share()
      }),
      board.subscribe(share),
    ]
    return () => stops.forEach((stop) => stop())
  }

  subscribeGuesses(listener: (guesses: PlayerGuess[]) => void): () => void {
    return this.store.subscribe(gamePath(this.joinCode), (game) => listener(guessesOf(parseGame(game))))
  }

  subscribeBingo(listener: (caller: string | undefined) => void): () => void {
    return this.store.subscribe(gamePath(this.joinCode), (game) =>
      listener(firstBingoCaller(parseGame(game))),
    )
  }
}

export class LinkedHost extends LinkedPlayerSession {
  mirror(game: Pick<Game, 'subscribe' | 'settings'>): () => void {
    let mirrored: string | undefined
    return game.subscribe((turn) => {
      const stored = encodeTurn(linkedTurnOf(turn, game.settings.difficulty))
      const serialized = JSON.stringify(stored)
      if (serialized === mirrored) return
      mirrored = serialized
      this.store.write(turnPath(this.joinCode), stored).catch(() => {
        if (mirrored === serialized) mirrored = undefined
      })
    })
  }

  async leave(): Promise<void> {
    await this.store.write(endedPath(this.joinCode), encodeEnded())
    await this.store.write(gamePath(this.joinCode), null)
  }
}

export class LinkedGuest extends LinkedPlayerSession {
  leave(): Promise<void> {
    return this.store.write(this.ownPlayerPath, null)
  }

  onEnded(listener: () => void): () => void {
    let ended = false
    return this.store.subscribe(gamePath(this.joinCode), (game) => {
      const parsed = parseGame(game)
      if (ended || (parsed !== undefined && !parsed.ended)) return
      ended = true
      listener()
    })
  }

  subscribeTurn(listener: (turn: LinkedTurn) => void): () => void {
    return this.store.subscribe(turnPath(this.joinCode), (stored) => listener(parseTurn(stored)))
  }
}

function handedInGuessOf({ guess }: Board, turn: LinkedTurn): SharedGuess | null {
  if (turn.phase === 'waiting' || guess.status !== 'handedIn') return null
  return { handedIn: true }
}

function revealedGuessOf({ guess, turnMark }: Board, previous: SharedGuess | undefined): SharedGuess | null {
  if (guess.status === 'handedIn') return { handedIn: true, text: guess.text }
  const text = turnMark?.guess ?? previous?.text
  if (turnMark !== undefined && text !== undefined) return { handedIn: true, text, marked: true }
  return previous ?? null
}

function guessesOf(game: LinkedGameSnapshot | undefined): PlayerGuess[] {
  return playersOf(game).map(({ name, host, guess }) => ({ name, host, handedIn: false, ...guess }))
}

function playersOf(game: LinkedGameSnapshot | undefined): (LinkedPlayer & { guess?: SharedGuess })[] {
  return (game?.players ?? [])
    .flatMap(({ name, host, guess }) => (name !== undefined && name !== '' ? [{ name, host, guess }] : []))
    .sort((first, second) => Number(second.host) - Number(first.host))
}

function firstBingoCaller(game: LinkedGameSnapshot | undefined): string | undefined {
  return (game?.players ?? [])
    .flatMap(({ uid, name, bingoCalledAt }) =>
      name !== undefined && bingoCalledAt !== undefined ? [{ uid, name, bingoCalledAt }] : [],
    )
    .sort((first, second) => first.bingoCalledAt - second.bingoCalledAt || first.uid.localeCompare(second.uid))[0]?.name
}

function generateJoinCode(random: RandomSource): string {
  return Array.from(
    { length: JOIN_CODE_LENGTH },
    () => JOIN_CODE_ALPHABET[Math.floor(random() * JOIN_CODE_ALPHABET.length)],
  ).join('')
}
