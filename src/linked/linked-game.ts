import type { Board, TurnMarking } from '../board/board'
import { categoryColour } from '../game/categories'
import type { RandomSource } from '../game/dependencies'
import type { Game } from '../game/game'
import type { LinkedGameStore } from './linked-game-store'
import { linkedTurnOf, storedTurnOf, type LinkedTurn } from './linked-turn'

const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'
const JOIN_CODE_LENGTH = 4
const JOIN_CODE_PATTERN = new RegExp(`^[${JOIN_CODE_ALPHABET}]{${JOIN_CODE_LENGTH}}$`)
const JOIN_PARAMETER = 'unirse'
const LINKED_GAME_LIFETIME = 24 * 60 * 60 * 1000
const GAMES_PATH = 'games'

export type LinkedPlayer = { name: string; host: boolean }

export type Verdict = 'accepted' | 'rejected'

export type PlayerGuess = LinkedPlayer & { handedIn: boolean; text?: string; verdict?: Verdict }

export type HostDependencies = { store: LinkedGameStore; random: RandomSource; now: () => number }

export type JoinRequest = { store: LinkedGameStore; board: Board; joinCode: string; name: string }

export type JoinResult =
  | { outcome: 'joined'; guest: LinkedGuest }
  | { outcome: 'unknown-join-code' }
  | { outcome: 'needs-board' }

export type RejoinedLinkedGame =
  | { role: 'host'; session: LinkedHost; started: boolean }
  | { role: 'guest'; session: LinkedGuest }

type StoredPlayer = { name?: unknown; bingoCalledAt?: unknown; guess?: unknown }

type StoredGuess = { handedIn: true; text?: string; verdict?: Verdict }

type StoredGame = {
  hostUid: string
  createdAt?: unknown
  ended?: unknown
  turn?: unknown
  players?: Record<string, StoredPlayer>
}

export async function hostLinkedGame({ store, random, now }: HostDependencies): Promise<LinkedHost> {
  const createdAt = now()
  await deleteGamesCreatedBefore(store, createdAt - LINKED_GAME_LIFETIME).catch(() => {})
  for (;;) {
    const joinCode = generateJoinCode(random)
    if (await store.claim(gamePath(joinCode), { hostUid: store.uid, createdAt })) return new LinkedHost(store, joinCode)
  }
}

async function deleteGamesCreatedBefore(store: LinkedGameStore, cutoff: number): Promise<void> {
  const games = await store.read(GAMES_PATH)
  if (typeof games !== 'object' || games === null) return
  await Promise.all(
    Object.entries(games)
      .filter(([, game]) => isStoredGame(game) && typeof game.createdAt === 'number' && game.createdAt < cutoff)
      .map(([joinCode]) => store.write(gamePath(joinCode), null)),
  )
}

export async function hostIfLinked({
  game,
  connect,
  random,
  now,
}: {
  game: Pick<Game, 'linked'>
  connect: () => LinkedGameStore
  random: RandomSource
  now: () => number
}): Promise<LinkedHost | undefined> {
  return game.linked ? hostLinkedGame({ store: connect(), random, now }) : undefined
}

export async function joinLinkedGame({ store, board, joinCode, name }: JoinRequest): Promise<JoinResult> {
  const normalizedCode = normalizeJoinCode(joinCode)
  if (!JOIN_CODE_PATTERN.test(normalizedCode) || !isStoredGame(await store.read(gamePath(normalizedCode))))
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
  const game = await store.read(gamePath(joinCode))
  if (!isStoredGame(game) || game.ended === true) return undefined
  if (role === 'host')
    return game.hostUid === store.uid
      ? { role, session: new LinkedHost(store, joinCode), started: game.turn !== undefined }
      : undefined
  return game.players?.[store.uid] !== undefined ? { role, session: new LinkedGuest(store, joinCode) } : undefined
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
    return this.store.write(this.ownPlayerPath, { name: name.trim() })
  }

  protected get ownPlayerPath(): string {
    return `${gamePath(this.joinCode)}/players/${this.store.uid}`
  }

  subscribePlayers(listener: (players: LinkedPlayer[]) => void): () => void {
    return this.store.subscribe(gamePath(this.joinCode), (game) =>
      listener(isStoredGame(game) ? playersOf(game).map(({ name, host }) => ({ name, host })) : []),
    )
  }

  callBingos(board: Board, now: () => number): () => void {
    const bingoPath = `${gamePath(this.joinCode)}/players/${this.store.uid}/bingoCalledAt`
    let bingoLines: Set<string> | undefined
    let called = false
    const stopWatchingBoard = board.subscribe(({ bingoLines: current }) => {
      const keys = new Set(current.map((line) => line.join(',')))
      const hasNewLine = bingoLines !== undefined && [...keys].some((key) => !bingoLines?.has(key))
      bingoLines = keys
      if (hasNewLine && !called) {
        called = true
        void this.store.write(bingoPath, now())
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
    const guessPath = `${this.ownPlayerPath}/guess`
    let turn: LinkedTurn = { phase: 'waiting' }
    let shared: string | undefined
    let revealed: StoredGuess | undefined
    let alreadyShared: StoredGuess | undefined
    const share = () => {
      const guess =
        turn.phase === 'reveal' ? revealedGuessOf(board, revealed ?? alreadyShared) : storedGuessOf(board, turn)
      revealed = turn.phase === 'reveal' ? (guess ?? undefined) : undefined
      const serialized = JSON.stringify(guess)
      if (serialized === shared) return
      shared = serialized
      this.store.write(guessPath, guess).catch(() => {
        if (shared === serialized) shared = undefined
      })
    }
    const stops = [
      this.store.subscribe(guessPath, (stored) => {
        alreadyShared = isStoredGuess(stored) && typeof stored.text === 'string' ? stored : undefined
      }),
      this.store.subscribe(turnPath(this.joinCode), (stored) => {
        turn = linkedTurnOf(stored)
        share()
      }),
      board.subscribe(share),
    ]
    return () => stops.forEach((stop) => stop())
  }

  subscribeGuesses(listener: (guesses: PlayerGuess[]) => void): () => void {
    return this.store.subscribe(gamePath(this.joinCode), (game) => listener(isStoredGame(game) ? guessesOf(game) : []))
  }

  subscribeBingo(listener: (caller: string | undefined) => void): () => void {
    return this.store.subscribe(gamePath(this.joinCode), (game) =>
      listener(isStoredGame(game) ? firstBingoCaller(game) : undefined),
    )
  }
}

export class LinkedHost extends LinkedPlayerSession {
  mirror(game: Pick<Game, 'subscribe' | 'difficulty'>): () => void {
    let mirrored: string | undefined
    return game.subscribe((turn) => {
      const stored = storedTurnOf(turn, game.difficulty)
      const serialized = JSON.stringify(stored)
      if (serialized === mirrored) return
      mirrored = serialized
      this.store.write(turnPath(this.joinCode), stored).catch(() => {
        if (mirrored === serialized) mirrored = undefined
      })
    })
  }

  async leave(): Promise<void> {
    await this.store.write(`${gamePath(this.joinCode)}/ended`, true)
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
      if (ended || (isStoredGame(game) && game.ended !== true)) return
      ended = true
      listener()
    })
  }

  subscribeTurn(listener: (turn: LinkedTurn) => void): () => void {
    return this.store.subscribe(turnPath(this.joinCode), (stored) => listener(linkedTurnOf(stored)))
  }

  followTurnMarking(board: Board, listener: (marking: TurnMarking | undefined) => void = () => {}): () => void {
    let marking: TurnMarking | undefined
    const stopFollowing = this.subscribeTurn((turn) => {
      if (turn.phase === 'reveal') {
        if (marking !== undefined) return
        marking = board.openTurnMarking(categoryColour(turn.category.id))
        listener(marking)
        return
      }
      if (marking === undefined) return
      marking.close()
      marking = undefined
      listener(undefined)
    })
    return () => {
      stopFollowing()
      marking?.close()
    }
  }
}

function storedGuessOf({ guess }: Board, turn: LinkedTurn): StoredGuess | null {
  if (turn.phase === 'waiting' || guess.status !== 'handedIn') return null
  return { handedIn: true }
}

function revealedGuessOf({ guess }: Board, previous: StoredGuess | undefined): StoredGuess | null {
  if (guess.status === 'handedIn') return { handedIn: true, text: guess.text }
  if (guess.status === 'accepted') return { handedIn: true, text: guess.text, verdict: 'accepted' }
  if (previous === undefined || previous.verdict === 'accepted') return previous ?? null
  return { ...previous, verdict: 'rejected' }
}

function guessesOf(game: StoredGame): PlayerGuess[] {
  return playersOf(game).map(({ uid, ...player }) => {
    const guess = game.players?.[uid]?.guess
    if (!isStoredGuess(guess)) return { ...player, handedIn: false }
    if (typeof guess.text !== 'string') return { ...player, handedIn: true }
    return isVerdict(guess.verdict)
      ? { ...player, handedIn: true, text: guess.text, verdict: guess.verdict }
      : { ...player, handedIn: true, text: guess.text }
  })
}

function isVerdict(value: unknown): value is Verdict {
  return value === 'accepted' || value === 'rejected'
}

function isStoredGuess(value: unknown): value is StoredGuess {
  return typeof value === 'object' && value !== null && (value as StoredGuess).handedIn === true
}

function playersOf({ hostUid, players = {} }: StoredGame): (LinkedPlayer & { uid: string })[] {
  return Object.entries(players)
    .flatMap(([uid, { name }]) =>
      typeof name === 'string' && name !== '' ? [{ uid, name, host: uid === hostUid }] : [],
    )
    .sort((first, second) => Number(second.host) - Number(first.host))
}

function firstBingoCaller({ players = {} }: StoredGame): string | undefined {
  return Object.entries(players)
    .flatMap(([uid, { name, bingoCalledAt }]) =>
      typeof name === 'string' && typeof bingoCalledAt === 'number' ? [{ uid, name, bingoCalledAt }] : [],
    )
    .sort((first, second) => first.bingoCalledAt - second.bingoCalledAt || first.uid.localeCompare(second.uid))[0]?.name
}

function isStoredGame(value: unknown): value is StoredGame {
  return typeof value === 'object' && value !== null && typeof (value as StoredGame).hostUid === 'string'
}

function generateJoinCode(random: RandomSource): string {
  return Array.from(
    { length: JOIN_CODE_LENGTH },
    () => JOIN_CODE_ALPHABET[Math.floor(random() * JOIN_CODE_ALPHABET.length)],
  ).join('')
}

function gamePath(joinCode: string): string {
  return `${GAMES_PATH}/${joinCode}`
}

function turnPath(joinCode: string): string {
  return `${gamePath(joinCode)}/turn`
}
