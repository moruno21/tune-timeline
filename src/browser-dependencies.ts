import type { Clock, HttpTransport, KeyValueStorage, RandomSource } from './game/dependencies'

export const fetchTransport: HttpTransport = {
  async getJson(url) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
    return response.json()
  },
}

export const localStorageStorage: KeyValueStorage = {
  get: (key) => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
}

export const mathRandom: RandomSource = Math.random

export const realClock: Clock = {
  wait: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
}
