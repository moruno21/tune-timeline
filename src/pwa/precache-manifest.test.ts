import { describe, expect, it } from 'vitest'
import { buildPrecacheManifest, type DeployedFile } from './precache-manifest'

const deploy: DeployedFile[] = [
  { fileName: 'index.html', content: '<script src="/tune-timeline/assets/index-abc.js">' },
  { fileName: 'assets/index-abc.js', content: 'console.log(1)' },
  { fileName: 'assets/index-abc.js.map', content: '{}' },
  { fileName: 'sw.js', content: 'self' },
  { fileName: 'silent.wav', content: new Uint8Array([1, 2, 3]) },
]

function replaceContent(fileName: string, content: DeployedFile['content']): DeployedFile[] {
  return deploy.map((file) => (file.fileName === fileName ? { ...file, content } : file))
}

describe('precache manifest', () => {
  it('precaches every deployed file under the base path except the service worker and source maps', () => {
    const manifest = buildPrecacheManifest({ base: '/tune-timeline/', files: deploy })

    expect(manifest.appShell).toBe('/tune-timeline/index.html')
    expect(manifest.urls).toEqual([
      '/tune-timeline/assets/index-abc.js',
      '/tune-timeline/index.html',
      '/tune-timeline/silent.wav',
    ])
  })

  it('gets a new version when a deploy changes any file', () => {
    const before = buildPrecacheManifest({ base: '/tune-timeline/', files: deploy })
    const changedPage = buildPrecacheManifest({ base: '/tune-timeline/', files: replaceContent('index.html', '<title>Temazo</title>') })
    const changedAudio = buildPrecacheManifest({ base: '/tune-timeline/', files: replaceContent('silent.wav', new Uint8Array([9])) })
    const unchanged = buildPrecacheManifest({ base: '/tune-timeline/', files: [...deploy].reverse() })

    expect(changedPage.version).not.toBe(before.version)
    expect(changedAudio.version).not.toBe(before.version)
    expect(unchanged.version).toBe(before.version)
  })

  it('refuses a deploy without the app shell', () => {
    expect(() =>
      buildPrecacheManifest({ base: '/tune-timeline/', files: deploy.filter(({ fileName }) => fileName !== 'index.html') }),
    ).toThrow('index.html')
  })
})
