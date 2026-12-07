export interface PrecacheManifest {
  version: string
  appShell: string
  urls: string[]
}

interface WorkerCache {
  addAll(urls: string[]): Promise<void>
  match(request: Request | string, options?: { ignoreVary?: boolean }): Promise<Response | undefined>
}

interface WorkerCaches {
  open(name: string): Promise<WorkerCache>
  keys(): Promise<string[]>
  delete(name: string): Promise<boolean>
}

interface LifecycleEvent {
  waitUntil(promise: Promise<unknown>): void
}

interface FetchEvent extends LifecycleEvent {
  request: Request
  respondWith(response: Promise<Response>): void
}

export interface WorkerScope {
  origin: string
  caches: WorkerCaches
  fetch(request: Request): Promise<Response>
  skipWaiting(): Promise<void>
  claimClients(): Promise<void>
  addEventListener(type: 'install' | 'activate', listener: (event: LifecycleEvent) => void): void
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void
}

const CACHE_PREFIX = 'temazo-'

export function handleServiceWorkerEvents(scope: WorkerScope, manifest: PrecacheManifest): void {
  const cacheName = `${CACHE_PREFIX}${manifest.version}`

  scope.addEventListener('install', (event) => {
    event.waitUntil(
      scope.caches
        .open(cacheName)
        .then((cache) => cache.addAll(manifest.urls))
        .then(() => scope.skipWaiting()),
    )
  })

  scope.addEventListener('activate', (event) => {
    event.waitUntil(
      scope.caches
        .keys()
        .then((names) =>
          Promise.all(
            names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== cacheName).map((name) => scope.caches.delete(name)),
          ),
        )
        .then(() => scope.claimClients()),
    )
  })

  scope.addEventListener('fetch', (event) => {
    const { request } = event
    if (request.method !== 'GET' || new URL(request.url).origin !== scope.origin) return
    if (request.mode === 'navigate') {
      event.respondWith(loadAppShell(request))
      return
    }
    event.respondWith(loadAsset(request))
  })

  async function loadAppShell(request: Request): Promise<Response> {
    const cache = await scope.caches.open(cacheName)
    try {
      return await scope.fetch(request)
    } catch (error) {
      const appShell = await cache.match(manifest.appShell)
      if (appShell) return appShell
      throw error
    }
  }

  async function loadAsset(request: Request): Promise<Response> {
    const cache = await scope.caches.open(cacheName)
    return (await cache.match(request, { ignoreVary: true })) ?? scope.fetch(request)
  }
}
