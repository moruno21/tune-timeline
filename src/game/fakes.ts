import type { Clock, HttpTransport, KeyValueStorage, RandomSource } from './dependencies'

export class FakeTransport implements HttpTransport {
  private readonly responses = new Map<string, unknown>()
  readonly requests: string[] = []

  respond(url: string, body: unknown): void {
    this.responses.set(url, body)
  }

  async getJson(url: string): Promise<unknown> {
    return this.recorded(url)
  }

  async getJsonp(url: string): Promise<unknown> {
    return this.recorded(url)
  }

  private recorded(url: string): unknown {
    this.requests.push(url)
    if (!this.responses.has(url)) throw new Error(`No recorded response for ${url}`)
    return this.responses.get(url)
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

  advance(milliseconds: number): void {
    this.now += milliseconds
    for (const timer of this.timers.filter((timer) => timer.dueAt <= this.now)) {
      this.timers.splice(this.timers.indexOf(timer), 1)
      timer.resolve()
    }
  }
}
