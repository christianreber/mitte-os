import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { lokalerDienst } from './dienst.mjs'

const ordner = new URL('../../daten/', import.meta.url)
mkdirSync(ordner, { recursive: true, mode: 0o700 })
const dienst = lokalerDienst(fileURLToPath(new URL('mitte.sqlite', ordner)),process.env.MITTE_WEBSITE,{
  lokal:{konto:Number(process.env.MITTE_BOAT_KONTO),token:process.env.MITTE_BOAT_ZUGANG}
})
const port = Number(process.env.MITTE_PORT || 4322)
dienst.listen(port, '127.0.0.1', () => {
  console.log(`MITTE OS läuft unter http://127.0.0.1:${port}/`)
})
