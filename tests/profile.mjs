import { readFileSync } from 'node:fs'

const image=new Blob([readFileSync(new URL('../apps/web/media/favicon.png',import.meta.url))],{type:'image/png'})
export function registration(fields) {
  const data=new FormData()
  for (const [field,value] of Object.entries({ort:'Leipzig',foto:image,...fields})) {
    if (value!==null) data.set(field,value)
  }
  return data
}
