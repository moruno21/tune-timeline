export type HttpTransport = {
  getJson(url: string): Promise<unknown>
  getJsonp(url: string): Promise<unknown>
}

export type KeyValueStorage = {
  get(key: string): string | null
  set(key: string, value: string): void
  remove(key: string): void
}

export type RandomSource = () => number

export type Clock = {
  wait(milliseconds: number): Promise<void>
}
