import { createHash } from 'node:crypto'
import { loadFile as readFile } from '../api/website.mjs'

// Only fixed references from the interface. Private uploads go through
// /api/bilder.
const files=new Map()
const media=['/os/media/geist.woff2','/os/media/logo.webp','/os/icons/hugeicons.svg']
const example='/os/examples.js'
const template=(await readFile('/os/index.html')).inhalt.toString()

async function record(path) {
  const file=path===example
    ? {inhalt:Buffer.from('const people = [], examples = []'),format:'text/javascript; charset=utf-8'}
    : await readFile(path)
  let content=file.inhalt
  if (['/os/base.css','/os/navigation.js','/os/icons.js'].includes(path)) {
    let source=content.toString().replace('url("media/geist.woff2")','url("/os/media/geist.woff2")')
    for (const medium of media) source=source.replaceAll(medium,medium+files.get(medium).version)
    content=Buffer.from(source)
  }
  const version='?v='+createHash('sha256').update(content).digest('hex').slice(0,20)
  files.set(path,{...file,inhalt: content,version})
}
await Promise.all(media.map(record))
const references=/(?:src|href)="(\/os\/[\w./-]+\.(?:css|js|png))"/g
await Promise.all([...template.matchAll(references)].map(([,path])=>record(path)))
// The changelog only links the state that was actually deployed.
const state=process.env.RENDER_GIT_COMMIT
const stateAttribute=/^[0-9a-f]{40}$/.test(state)?` data-stand="${state}"`:''
// Only changes to the served web content should reload the desktop app.
const page=template.replace(references,(reference,path)=>reference.slice(0,-1)+files.get(path).version+'"')
export const interfacesVersion=createHash('sha256').update(page).digest('hex').slice(0,20)
export const ui=page.replace('<html lang="de">',`<html lang="de"${stateAttribute} data-oberflaeche="${interfacesVersion}">`)

export async function staticFile(url,res) {
  const file=files.get(url.pathname)
  if (file && url.search===file.version) {
    res.setHeader('Cache-Control','private, max-age=31536000, immutable')
    return file
  }
  // After a release, never permanently reuse old addresses for new content.
  return url.pathname===example?file:readFile(url.pathname)
}
