import type { Clock, HttpTransport, KeyValueStorage, RandomSource } from './game/dependencies'
import type { LinkedGameStore } from './linked/linked-game-store'

export const fetchTransport: HttpTransport = {
  async getJson(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MILLISECONDS) })
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
    return response.json()
  },
  getJsonp,
}

const FETCH_TIMEOUT_MILLISECONDS = 10000
const JSONP_TIMEOUT_MILLISECONDS = 10000
let jsonpCallbackCount = 0

function getJsonp(url: string): Promise<unknown> {
  const callbackName = `temazoJsonp${++jsonpCallbackCount}`
  const callbacks = window as unknown as Record<string, ((body: unknown) => void) | undefined>
  const script = document.createElement('script')
  return new Promise<unknown>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`JSONP timeout for ${url}`)), JSONP_TIMEOUT_MILLISECONDS)
    callbacks[callbackName] = (body) => {
      clearTimeout(timeout)
      resolve(body)
    }
    script.onerror = () => {
      clearTimeout(timeout)
      reject(new Error(`JSONP failed for ${url}`))
    }
    script.src = `${url}${url.includes('?') ? '&' : '?'}callback=${callbackName}`
    document.head.append(script)
  }).finally(() => {
    delete callbacks[callbackName]
    script.remove()
  })
}

export const localStorageStorage: KeyValueStorage = {
  get: (key) => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
  remove: (key) => localStorage.removeItem(key),
}

export const mathRandom: RandomSource = Math.random

export const realClock: Clock = {
  wait: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
}

let linkedGameStore: Promise<LinkedGameStore> | undefined

export function connectLinkedGameStore(): Promise<LinkedGameStore> {
  const connecting = (linkedGameStore ??= import('./linked/firebase-linked-game-store').then(
    ({ connectFirebaseLinkedGameStore }) => connectFirebaseLinkedGameStore(),
  ))
  connecting.catch(() => {
    if (linkedGameStore === connecting) linkedGameStore = undefined
  })
  return connecting
}
