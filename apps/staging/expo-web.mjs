import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { toCurrentRoute, toPreviousRoute } from '../expo/src/domain/routes.ts'

// Delivers the web export of apps/expo next to the existing web app.
const formats={
  '.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg',
  '.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2','.ico':'image/x-icon','.json':'application/json'
}

/** The desktop apps rely on the previous interface for badges, notifications and calls. */
export const isDesktopApp=(userAgent='')=>
  userAgent.includes('Electron/') || (userAgent.includes('AppleWebKit/') && !/ (?:Safari|Chrome|CriOS|FxiOS|Mobile)\//.test(userAgent))

// Dedicated service tools and the original demo projects have no Expo equivalent.
const servicePage=/^\/os\/(?:konferenz|verbindungen|verbinden|download|iphone)(?:\/|$)/
const classicPage=/^\/os\/(?:architektur|funktionen|technologien|entwurf\/[012]\/[0-3]|projekte\/import)\/?$/
const demoProject=/^\/os\/(?:projekt|fragen|abgeschlossen|gespeichert|entscheidungen)\/(?:agenten|werkstatt)(?:\/(?:arbeit|fragen|entscheidungen|entwuerfe|ansicht))?\/?$/

/**
 * Decides which interface answers and under which address. Every interface only knows its own
 * addresses, so links stay valid in both directions and also after switching back.
 */
export function route(path,search='',userAgent='',enabled=true) {
  if (!path.startsWith('/os/')) return {}
  const inside=path.slice('/os/'.length)+search
  const previous=toPreviousRoute(inside)
  const desktopPreview=userAgent.includes('Electron/') && userAgent.split(' ').includes('MitteExpo/1')
  if (!enabled || (isDesktopApp(userAgent) && !desktopPreview)) return previous===null?{}:{redirect:'/os/'+previous}
  if (previous!==null || path==='/os/') return {ported:true}
  const current=toCurrentRoute(inside)
  if (current!==null) return {redirect:'/os/'+current}
  if (servicePage.test(path) || classicPage.test(path) || demoProject.test(path) || /[?&]classic=1(?:&|$)/.test(search)) return {}
  // Let Expo Router render +not-found instead of silently switching to the old task list.
  return {ported:true}
}

// React Native Web and Reanimated create an empty <style> element and fill it through the
// CSSOM. The policy has to allow exactly this empty element, inline styles stay blocked.
const emptyStyle=`'sha256-${createHash('sha256').update('').digest('base64')}'`
export const allowEmptyStyle=policy=>policy.replace(/style-src 'self'/,`style-src 'self' ${emptyStyle}`)

const defaultExport=fileURLToPath(new URL('../expo/dist/',import.meta.url))

/** Returns null while the switch is off. A missing export stops the start instead of showing an empty page. */
export function expoWeb(env=process.env,folder=defaultExport) {
  if (env.MITTE_WEB!=='expo') return null
  if (!existsSync(join(folder,'index.html'))) {
    throw new Error('MITTE_WEB=expo ist gesetzt, aber der Webexport fehlt. Zuerst in apps/expo „npm run export:web“ ausführen.')
  }
  const files=new Map()
  for (const entry of readdirSync(folder,{recursive:true,withFileTypes:true})) {
    const file=join(entry.parentPath,entry.name)
    const format=formats[extname(entry.name)]
    if (!entry.isFile() || !format || entry.name==='metadata.json') continue
    files.set('/os/'+relative(folder,file).split(sep).join('/'),{content:readFileSync(file),format})
  }
  // Resolve icon references before the first paint. WebKit can leave external
  // SVG <use> nodes empty for a frame when a sidebar section is mounted.
  const sprite=readFileSync(new URL('../web/icons/hugeicons.svg',import.meta.url),'utf8')
    .replace('<svg ', '<svg id="workspace-icons" width="0" height="0" aria-hidden="true" ')
    .replaceAll('<symbol id="','<symbol id="workspace-icon-')
  const document=readFileSync(join(folder,'index.html'),'utf8').replace('<body>',()=>'<body>'+sprite)
  return {
    /** Only files of the export. Their names contain a hash of the content. */
    file(path) {
      if (!path.startsWith('/os/_expo/') && !path.startsWith('/os/assets/')) return null
      try { return files.get(decodeURIComponent(path)) ?? null } catch { return null }
    },
    document
  }
}
