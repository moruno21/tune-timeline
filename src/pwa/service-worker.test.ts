import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleServiceWorkerEvents, type PrecacheManifest, type WorkerScope } from './service-worker'

const ORIGIN = 'https://moruno21.github.io'
const BASE = '/tune-timeline/'

const manifest: PrecacheManifest = {
  version: 'v2',
  appShell: `${BASE}index.html`,
  urls: [`${BASE}index.html`, `${BASE}assets/index-abc.js`, `${BASE}silent.wav`],
}

function createFakeCaches() {
  const stores = new Map<string, Map<string, Response>>()
  const precacheRequests: Request[] = []
  const openStore = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    return stores.get(name)!
  }
  const caches = {
    async open(name: string) {
      const store = openStore(name)
      return {
        async addAll(requests: Request[]) {
          for (const request of requests) {
            precacheRequests.push(request)
            store.set(request.url, new Response(`cached ${new URL(request.url).pathname}`))
          }
        },
        async match(request: Request | string) {
          return store.get(new URL(typeof request === 'string' ? request : request.url, ORIGIN).href)?.clone()
        },
      }
    },
    async keys() {
      return [...stores.keys()]
    },
    async delete(name: string) {
      return stores.delete(name)
    },
  }
  return { caches, stores, precacheRequests }
}

type Network = (request: Request) => Promise<Response>

function createWorker(network: Network) {
  const listeners = new Map<string, (event: never) => void>()
  const { caches, stores, precacheRequests } = createFakeCaches()
  const scope: WorkerScope = {
    origin: ORIGIN,
    caches,
    fetch: network,
    skipWaiting: async () => {},
    claimClients: async () => {},
    addEventListener: (type, listener) => listeners.set(type, listener as (event: never) => void),
  }
  handleServiceWorkerEvents(scope, manifest)

  async function dispatchLifecycle(type: 'install' | 'activate') {
    const pending: Promise<unknown>[] = []
    listeners.get(type)!({ waitUntil: (promise: Promise<unknown>) => pending.push(promise) } as never)
    await Promise.all(pending)
  }

  async function dispatchFetch(request: Request): Promise<Response | undefined> {
    let response: Promise<Response> | undefined
    listeners.get('fetch')!({ request, respondWith: (value: Promise<Response>) => (response = value) } as never)
    return response
  }

  return { dispatchLifecycle, dispatchFetch, stores, precacheRequests }
}

const offline: Network = () => Promise.reject(new TypeError('Failed to fetch'))

function navigation(path: string): Request {
  const request = new Request(`${ORIGIN}${path}`)
  Object.defineProperty(request, 'mode', { value: 'navigate' })
  return request
}

describe('service worker', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('precaches each deploy from the server, not from the browser HTTP cache', async () => {
    const worker = createWorker(offline)
    await worker.dispatchLifecycle('install')

    expect(worker.precacheRequests.map((request) => [new URL(request.url).pathname, request.cache])).toEqual(
      manifest.urls.map((url) => [url, 'reload']),
    )
  })

  it('opens the app shell when the network hangs', async () => {
    vi.useFakeTimers()
    const worker = createWorker(() => new Promise<Response>(() => {}))
    await worker.dispatchLifecycle('install')

    const response = worker.dispatchFetch(navigation(BASE))
    await vi.advanceTimersByTimeAsync(5000)

    expect(await (await response)?.text()).toBe(`cached ${BASE}index.html`)
  })

  it('leaves media range requests to the network', async () => {
    const worker = createWorker(offline)
    await worker.dispatchLifecycle('install')

    const response = await worker.dispatchFetch(new Request(`${ORIGIN}${BASE}silent.wav`, { headers: { Range: 'bytes=0-1' } }))

    expect(response).toBeUndefined()
  })

  it('opens the app shell without network once installed', async () => {
    const worker = createWorker(offline)
    await worker.dispatchLifecycle('install')

    const response = await worker.dispatchFetch(navigation(BASE))

    expect(await response?.text()).toBe(`cached ${BASE}index.html`)
  })

  it('serves cached app assets without network', async () => {
    const worker = createWorker(offline)
    await worker.dispatchLifecycle('install')

    const response = await worker.dispatchFetch(new Request(`${ORIGIN}${BASE}assets/index-abc.js`))

    expect(await response?.text()).toBe(`cached ${BASE}assets/index-abc.js`)
  })

  it('loads the latest deployed page when online', async () => {
    const worker = createWorker(async () => new Response('fresh deploy'))
    await worker.dispatchLifecycle('install')

    const response = await worker.dispatchFetch(navigation(BASE))

    expect(await response?.text()).toBe('fresh deploy')
  })

  it('leaves Snippet lookups to the network', async () => {
    const worker = createWorker(offline)
    await worker.dispatchLifecycle('install')

    const response = await worker.dispatchFetch(new Request('https://itunes.apple.com/lookup?id=1'))

    expect(response).toBeUndefined()
  })

  it('drops the caches of previous deploys on activation', async () => {
    const worker = createWorker(offline)
    worker.stores.set('temazo-v1', new Map())
    await worker.dispatchLifecycle('install')
    await worker.dispatchLifecycle('activate')

    expect([...worker.stores.keys()]).toEqual(['temazo-v2'])
  })
})
