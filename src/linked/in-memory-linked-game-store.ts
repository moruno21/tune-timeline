import type { LinkedGameStore } from './linked-game-store'

type Node = { [key: string]: unknown }

type Subscription = { uid: string; segments: string[]; listener: (value: unknown) => void }

type Connection = {
  online: boolean
  pendingWrites: { segments: string[]; value: () => unknown }[]
  connectionListeners: Set<(connected: boolean) => void>
}

export class InMemoryLinkedGameDatabase {
  private root: Node = {}
  private readonly subscriptions = new Set<Subscription>()
  private readonly connectionsByUid = new Map<string, Connection>()
  private connections = 0
  private serverTime = 0

  connect(uid = `player-${this.connections + 1}`): LinkedGameStore {
    this.connections++
    const connection = this.connectionOf(uid)
    return {
      uid,
      read: async (path) => this.valueAt(segmentsOf(path)),
      write: async (path, value) => this.writeWhenOnline(connection, segmentsOf(path), () => value),
      writeServerTime: async (path) => this.writeWhenOnline(connection, segmentsOf(path), () => ++this.serverTime),
      claim: async (path, value) => {
        const segments = segmentsOf(path)
        if (this.valueAt(segments) !== null) return false
        this.write(segments, value)
        return true
      },
      subscribe: (path, listener) => {
        const subscription = { uid, segments: segmentsOf(path), listener }
        this.subscriptions.add(subscription)
        listener(this.valueAt(subscription.segments))
        return () => this.subscriptions.delete(subscription)
      },
      subscribeConnection: (listener) => {
        connection.connectionListeners.add(listener)
        listener(connection.online)
        return () => connection.connectionListeners.delete(listener)
      },
    }
  }

  get connectionCount(): number {
    return this.connections
  }

  setOnline(uid: string, online: boolean): void {
    const connection = this.connectionOf(uid)
    if (connection.online === online) return
    connection.online = online
    if (online) {
      for (const { segments, value } of connection.pendingWrites.splice(0)) this.write(segments, value())
      for (const subscription of [...this.subscriptions])
        if (subscription.uid === uid) subscription.listener(this.valueAt(subscription.segments))
    }
    for (const listener of [...connection.connectionListeners]) listener(online)
  }

  private writeWhenOnline(connection: Connection, segments: string[], value: () => unknown): void {
    if (connection.online) this.write(segments, value())
    else connection.pendingWrites.push({ segments, value })
  }

  private connectionOf(uid: string): Connection {
    let connection = this.connectionsByUid.get(uid)
    if (connection === undefined) {
      connection = { online: true, pendingWrites: [], connectionListeners: new Set() }
      this.connectionsByUid.set(uid, connection)
    }
    return connection
  }

  private valueAt(segments: string[]): unknown {
    let node: unknown = this.root
    for (const segment of segments) {
      if (!isNode(node) || !(segment in node)) return null
      node = node[segment]
    }
    return structuredClone(node)
  }

  private write(segments: string[], value: unknown): void {
    const [last, ...parents] = [...segments].reverse()
    let node = this.root
    for (const segment of parents.reverse()) {
      const child = node[segment]
      node = isNode(child) ? child : (node[segment] = {})
    }
    if (value === null || value === undefined) delete node[last]
    else node[last] = structuredClone(value)
    for (const subscription of [...this.subscriptions])
      if (this.connectionOf(subscription.uid).online && overlaps(subscription.segments, segments))
        subscription.listener(this.valueAt(subscription.segments))
  }
}

function segmentsOf(path: string): string[] {
  return path.split('/').filter((segment) => segment !== '')
}

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null
}

function overlaps(subscribed: string[], written: string[]): boolean {
  const shared = Math.min(subscribed.length, written.length)
  return subscribed.slice(0, shared).every((segment, index) => segment === written[index])
}
