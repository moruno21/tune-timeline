import { handleServiceWorkerEvents, type PrecacheManifest, type WorkerScope } from './service-worker'

declare const __PRECACHE_MANIFEST__: PrecacheManifest

interface ServiceWorkerGlobal {
  location: Location
  skipWaiting(): Promise<void>
  clients: { claim(): Promise<void> }
  addEventListener(type: string, listener: (event: never) => void): void
}

const worker = self as unknown as ServiceWorkerGlobal

handleServiceWorkerEvents(
  {
    origin: worker.location.origin,
    caches,
    fetch: (request) => fetch(request),
    skipWaiting: () => worker.skipWaiting(),
    claimClients: () => worker.clients.claim(),
    addEventListener: worker.addEventListener.bind(worker) as WorkerScope['addEventListener'],
  },
  __PRECACHE_MANIFEST__,
)
