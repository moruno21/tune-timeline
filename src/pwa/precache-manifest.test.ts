import { describe, expect, it } from 'vitest'
import { buildPrecacheManifest } from './precache-manifest'

const deploy = [
  { fileName: 'index.html', content: '<script src="/tune-timeline/assets/index-abc.js">' },
  { fileName: 'assets/index-abc.js', content: 'console.log(1)' },
  { fileName: 'assets/index-abc.js.map', content: '{}' },
  { fileName: 'sw.js', content: 'self' },
]

describe('precache manifest', () => {
  it('precaches every deployed file under the base path except the service worker and source maps', () => {
    const manifest = buildPrecacheManifest({ base: '/tune-timeline/', files: deploy, publicFiles: ['silent.wav'] })

    expect(manifest.appShell).toBe('/tune-timeline/index.html')
    expect(manifest.urls).toEqual([
      '/tune-timeline/assets/index-abc.js',
      '/tune-timeline/index.html',
      '/tune-timeline/silent.wav',
    ])
  })

  it('gets a new version when a deploy changes any file', () => {
    const before = buildPrecacheManifest({ base: '/tune-timeline/', files: deploy, publicFiles: [] })
    const after = buildPrecacheManifest({
      base: '/tune-timeline/',
      files: deploy.map((file) => (file.fileName === 'index.html' ? { ...file, content: '<title>Temazo</title>' } : file)),
      publicFiles: [],
    })
    const unchanged = buildPrecacheManifest({ base: '/tune-timeline/', files: [...deploy].reverse(), publicFiles: [] })

    expect(after.version).not.toBe(before.version)
    expect(unchanged.version).toBe(before.version)
  })
})
