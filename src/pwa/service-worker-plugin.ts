import type { Plugin } from 'vite'
import { buildPrecacheManifest, SERVICE_WORKER_FILE_NAME } from './precache-manifest.ts'

const SERVICE_WORKER_ENTRY_NAME = 'sw'
const MANIFEST_PLACEHOLDER = '__PRECACHE_MANIFEST__'

export function serviceWorker({ entry, publicFiles }: { entry: string; publicFiles: string[] }): Plugin {
  let base = '/'
  let publicDir = ''
  return {
    name: 'temazo-service-worker',
    apply: 'build',
    config: () => ({
      build: {
        rollupOptions: {
          input: { index: 'index.html', [SERVICE_WORKER_ENTRY_NAME]: entry },
          output: {
            entryFileNames: (chunk) =>
              chunk.name === SERVICE_WORKER_ENTRY_NAME ? SERVICE_WORKER_FILE_NAME : 'assets/[name]-[hash].js',
          },
        },
      },
    }),
    configResolved: (config) => {
      base = config.base
      publicDir = config.publicDir
    },
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        const serviceWorkerChunk = bundle[SERVICE_WORKER_FILE_NAME]
        if (serviceWorkerChunk?.type !== 'chunk') this.error(`${SERVICE_WORKER_FILE_NAME} was not bundled`)
        const bundledFiles = Object.values(bundle).map((output) => ({
          fileName: output.fileName,
          content: output.type === 'chunk' ? output.code : output.source,
        }))
        const copiedPublicFiles = await Promise.all(
          publicFiles.map(async (fileName) => ({ fileName, content: await this.fs.readFile(`${publicDir}/${fileName}`) })),
        )
        const manifest = buildPrecacheManifest({ base, files: [...bundledFiles, ...copiedPublicFiles] })
        serviceWorkerChunk.code = serviceWorkerChunk.code.replaceAll(MANIFEST_PLACEHOLDER, JSON.stringify(manifest))
      },
    },
  }
}
