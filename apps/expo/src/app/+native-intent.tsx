import { currentRoute } from '@/domain/routes'

/** Links into the installed app may still carry the previous German addresses. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  // Only an open system sign-in can handle a preview return, never the navigation stack.
  if (path.startsWith('mitte-expo://dev-login/')) return null
  const inside = path.replace(/^[a-z-]+:\/\/\/?/, '').replace(/^\//, '').replace(/^os\//, '')
  const route = currentRoute(inside)
  return route === null ? path : `/${route}`
}
