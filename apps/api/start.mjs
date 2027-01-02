import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { localService } from './service.mjs'

const folder = new URL('../../daten/', import.meta.url)
mkdirSync(folder, { recursive: true, mode: 0o700 })
const service = localService(fileURLToPath(new URL('mitte.sqlite', folder)),process.env.MITTE_WEBSITE)
service.listen(4322, '127.0.0.1', () => {
  console.log('MITTE OS läuft unter http://127.0.0.1:4322/')
})
