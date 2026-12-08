export type LinkedGameStore = {
  readonly uid: string
  read(path: string): Promise<unknown>
  write(path: string, value: unknown): Promise<void>
  writeServerTime(path: string): Promise<void>
  claim(path: string, value: unknown): Promise<boolean>
  subscribe(path: string, listener: (value: unknown) => void): () => void
  subscribeConnection(listener: (connected: boolean) => void): () => void
}
