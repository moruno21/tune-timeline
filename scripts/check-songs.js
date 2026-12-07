import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const [csvArgument] = process.argv.slice(2)
if (!csvArgument) {
  console.error('Usage: npm run check-songs -- <deck.csv>, for example src/game/decks/rock.csv')
  process.exit(1)
}
const csvPath = resolve(process.env.INIT_CWD ?? process.cwd(), csvArgument)

const inlineConfig = { root, configFile: false, logLevel: 'silent' }
const { module: checkSongsModule } = await runnerImport('/src/game/check-songs.ts', inlineConfig)
const { module: nodeDependencies } = await runnerImport('/src/node-dependencies.ts', inlineConfig)

const checks = await checkSongsModule.checkSongs(await readFile(csvPath, 'utf8'), nodeDependencies.nodeTransport)
for (const check of checks) console.log(checkSongsModule.formatSongCheck(check))
