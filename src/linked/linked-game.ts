import type { Board } from '../board/board'
import type { RandomSource } from '../game/dependencies'
import type { Game } from '../game/game'
import type { LinkedGameStore } from './linked-game-store'
import { linkedTurnOf, storedTurnOf, type LinkedTurn } from './linked-turn'

const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'
const JOIN_CODE_LENGTH = 4
const JOIN_CODE_PATTERN = new RegExp(`^[${JOIN_CODE_ALPHABET}]{${JOIN_CODE_LENGTH}}$`)
const JOIN_PARAMETER = 'unirse'

export type LinkedPlayer = { name: string; host: boolean }

export type HostDependencies = { store: LinkedGameStore; random: RandomSource }

export type JoinRequest = { store: LinkedGameStore; board: Board; joinCode: string; name: string }

export type JoinResult =
  | { outcome: 'joined'; guest: LinkedGuest }
  | { outcome: 'unknown-join-code' }
  | { outcome: 'needs-board' }

export type RejoinedLinkedGame =
  | { role: 'host'; session: LinkedHost; started: boolean }
  | { role: 'guest'; session: LinkedGuest }

type StoredPlayer = { name?: unknown; bingoCalledAt?: unknown }

type StoredGame = { hostUid: string; turn?: unknown; players?: Record<string, StoredPlayer> }

export async function hostLinkedGame({ store, random }: HostDependencies): Promise<LinkedHost> {
  for (;;) {
    const joinCode = generateJoinCode(random)
    if (await store.claim(gamePath(joinCode), { hostUid: store.uid })) return new LinkedHost(store, joinCode)
  }
}

export async function hostIfLinked({
  game,
  connect,
  random,
}: {
  game: Pick<Game, 'linked'>
  connect: () => LinkedGameStore
  random: RandomSource
}): Promise<LinkedHost | undefined> {
  return game.linked ? hostLinkedGame({ store: connect(), random }) : undefined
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
  if (!isStoredGame(game)) return undefined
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
    return this.store.write(`${gamePath(this.joinCode)}/players/${this.store.uid}`, { name: name.trim() })
  }

  subscribePlayers(listener: (players: LinkedPlayer[]) => void): () => void {
    return this.store.subscribe(gamePath(this.joinCode), (game) => listener(isStoredGame(game) ? playersOf(game) : []))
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
}

export class LinkedGuest extends LinkedPlayerSession {
  subscribeTurn(listener: (turn: LinkedTurn) => void): () => void {
    return this.store.subscribe(turnPath(this.joinCode), (stored) => listener(linkedTurnOf(stored)))
  }
}

function playersOf({ hostUid, players = {} }: StoredGame): LinkedPlayer[] {
  return Object.entries(players)
    .flatMap(([uid, { name }]) => (typeof name === 'string' && name !== '' ? [{ name, host: uid === hostUid }] : []))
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
  return `games/${joinCode}`
}

function turnPath(joinCode: string): string {
  return `${gamePath(joinCode)}/turn`
}
