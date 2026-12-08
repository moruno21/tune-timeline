import type { KeyValueStorage } from '../game/dependencies'
import type { LinkedGameStore } from './linked-game-store'
import { LinkedHost, rejoinLinkedGame, type LinkedGuest, type RejoinedLinkedGame } from './linked-game'

const LINKED_SESSION_KEY = 'temazo.linkedSession'

type RememberedSession = { role: 'host' | 'guest'; joinCode: string }

export function rememberLinkedSession(storage: KeyValueStorage, session: LinkedHost | LinkedGuest): void {
  const remembered: RememberedSession = {
    role: session instanceof LinkedHost ? 'host' : 'guest',
    joinCode: session.joinCode,
  }
  storage.set(LINKED_SESSION_KEY, JSON.stringify(remembered))
}

export function forgetLinkedSession(storage: KeyValueStorage): void {
  storage.remove(LINKED_SESSION_KEY)
}

export async function resumeLinkedGame({
  storage,
  connect,
}: {
  storage: KeyValueStorage
  connect: () => Promise<LinkedGameStore>
}): Promise<RejoinedLinkedGame | undefined> {
  const remembered = rememberedSession(storage)
  if (remembered === undefined) return undefined
  const resumed = await rejoinLinkedGame({ store: await connect(), ...remembered })
  if (resumed === undefined) forgetLinkedSession(storage)
  return resumed
}

function rememberedSession(storage: KeyValueStorage): RememberedSession | undefined {
  try {
    const value: unknown = JSON.parse(storage.get(LINKED_SESSION_KEY) ?? 'null')
    if (typeof value !== 'object' || value === null) return undefined
    const { role, joinCode } = value as Record<string, unknown>
    if ((role !== 'host' && role !== 'guest') || typeof joinCode !== 'string') return undefined
    return { role, joinCode }
  } catch {
    return undefined
  }
}
