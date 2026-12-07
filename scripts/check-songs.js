import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const [csvArgument] = process.argv.slice(2)
const csvPath = csvArgument
  ? resolve(process.env.INIT_CWD ?? process.cwd(), csvArgument)
  : resolve(root, 'src/game/default-deck.csv')

const inlineConfig = { root, configFile: false, logLevel: 'silent' }
const { module: checkSongsModule } = await runnerImport('/src/game/check-songs.ts', inlineConfig)
const { module: nodeDependencies } = await runnerImport('/src/node-dependencies.ts', inlineConfig)

const checks = await checkSongsModule.checkSongs(await readFile(csvPath, 'utf8'), nodeDependencies.nodeTransport)
for (const check of checks) console.log(checkSongsModule.formatSongCheck(check))
