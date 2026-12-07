import { describe, expect, it } from 'vitest'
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
  const openStore = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    return stores.get(name)!
  }
  const caches = {
    async open(name: string) {
      const store = openStore(name)
      return {
        async addAll(urls: string[]) {
          for (const url of urls) store.set(new URL(url, ORIGIN).href, new Response(`cached ${url}`))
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
  return { caches, stores }
}

type Network = (request: Request) => Promise<Response>

function createWorker(network: Network) {
  const listeners = new Map<string, (event: never) => void>()
  const { caches, stores } = createFakeCaches()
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

  return { dispatchLifecycle, dispatchFetch, stores }
}

const offline: Network = () => Promise.reject(new TypeError('Failed to fetch'))

function navigation(path: string): Request {
  const request = new Request(`${ORIGIN}${path}`)
  Object.defineProperty(request, 'mode', { value: 'navigate' })
  return request
}

describe('service worker', () => {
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
