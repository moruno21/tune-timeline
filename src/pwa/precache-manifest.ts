import type { PrecacheManifest } from './service-worker'

export interface DeployedFile {
  fileName: string
  content: string | Uint8Array
}

interface DeployContents {
  base: string
  files: DeployedFile[]
  publicFiles: string[]
}

export const SERVICE_WORKER_FILE_NAME = 'sw.js'
const APP_SHELL_FILE_NAME = 'index.html'

export function buildPrecacheManifest({ base, files, publicFiles }: DeployContents): PrecacheManifest {
  const deployedFiles = files
    .filter(({ fileName }) => fileName !== SERVICE_WORKER_FILE_NAME && !fileName.endsWith('.map'))
    .sort((left, right) => left.fileName.localeCompare(right.fileName))
  const fileNames = [...deployedFiles.map(({ fileName }) => fileName), ...publicFiles].sort()
  return {
    version: fingerprint(deployedFiles, publicFiles),
    appShell: `${base}${APP_SHELL_FILE_NAME}`,
    urls: fileNames.map((fileName) => `${base}${fileName}`),
  }
}

function fingerprint(files: DeployedFile[], publicFiles: string[]): string {
  const encoder = new TextEncoder()
  let hash = 0x811c9dc5
  const mix = (content: string | Uint8Array) => {
    for (const byte of typeof content === 'string' ? encoder.encode(content) : content) {
      hash = Math.imul(hash ^ byte, 0x01000193) >>> 0
    }
  }
  for (const { fileName, content } of files) {
    mix(fileName)
    mix(content)
  }
  publicFiles.forEach(mix)
  return hash.toString(16).padStart(8, '0')
}
