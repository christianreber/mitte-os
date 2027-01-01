import { currentRoute } from './routes.ts'

export type LinkTarget = { kind: 'app'; path: string } | { kind: 'web'; path: string } | { kind: 'external'; url: string }

/** Decides whether a link opens a screen of this app, a page of the existing web app or another website. */
export function resolveLink(href: string, origin = 'https://mitte.de'): LinkTarget | null {
  let path = href
  if (href.startsWith(`${origin}/`)) path = href.slice(origin.length)
  if (/^(https?:\/\/|mailto:)/i.test(path)) return { kind: 'external', url: path }
  if (path === '/os/' || path === '/os') return { kind: 'app', path: '/home' }
  if (/^\/(?:teilnahme\/|datenschutz\/|registrieren|impressum\/|api\/bilder\/[a-zA-Z0-9-]+)$/.test(path)) {
    return { kind: 'external', url: origin + path }
  }
  if (!path.startsWith('/os/') || /[\\\r\n]/.test(path)) return null
  const route = currentRoute(path.slice('/os/'.length))
  return route === null ? { kind: 'web', path } : { kind: 'app', path: `/${route}` }
}
