import { router } from 'expo-router'
import type { Href } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { Linking } from 'react-native'

import { serverOrigin, webUrl } from '@/data/config'
import { resolveLink } from '@/domain/links'
import { isWeb } from '@/theme/tokens'

/** Areas that are not ported yet open in the existing web app. */
export async function openLink(href: string): Promise<void> {
  const target = resolveLink(href, serverOrigin)
  if (!target) return
  if (target.kind === 'app') return router.push(target.path as Href)
  if (target.kind === 'web') {
    if (isWeb) return window.location.assign(target.path)
    await WebBrowser.openBrowserAsync(webUrl(target.path))
    return
  }
  if (isWeb) window.open(target.url, '_blank', 'noopener,noreferrer')
  else if (/^https?:/i.test(target.url)) await WebBrowser.openBrowserAsync(target.url)
  else await Linking.openURL(target.url)
}
