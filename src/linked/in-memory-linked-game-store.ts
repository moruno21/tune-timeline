import type { LinkedGameStore } from './linked-game-store'

type Node = { [key: string]: unknown }

type Subscription = { segments: string[]; listener: (value: unknown) => void }

export class InMemoryLinkedGameDatabase {
  private root: Node = {}
  private readonly subscriptions = new Set<Subscription>()
  private connections = 0

  connect(uid = `player-${this.connections + 1}`): LinkedGameStore {
    this.connections++
    return {
      uid,
      read: async (path) => this.valueAt(segmentsOf(path)),
      write: async (path, value) => this.write(segmentsOf(path), value),
      claim: async (path, value) => {
        const segments = segmentsOf(path)
        if (this.valueAt(segments) !== null) return false
        this.write(segments, value)
        return true
      },
      subscribe: (path, listener) => {
        const subscription = { segments: segmentsOf(path), listener }
        this.subscriptions.add(subscription)
        listener(this.valueAt(subscription.segments))
        return () => this.subscriptions.delete(subscription)
      },
    }
  }

  get connectionCount(): number {
    return this.connections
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
      if (overlaps(subscription.segments, segments)) subscription.listener(this.valueAt(subscription.segments))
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
