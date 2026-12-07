import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'
import { serviceWorker } from './src/pwa/service-worker-plugin.ts'

export default defineConfig({
  base: '/tune-timeline/',
  plugins: [
    svelte(),
    serviceWorker({
      entry: 'src/pwa/sw.ts',
      publicFiles: ['silent.wav', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'],
    }),
  ],
})
