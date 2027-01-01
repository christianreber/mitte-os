import { fromByteArray } from 'base64-js'
import { Image } from 'expo-image'

import { morning } from '@/theme/morning'

import { outlines, type IconProps } from './morning-paths'
export { Wordmark } from './wordmark'

export function MorningIcon({ name, size = 18, color = morning.text }: IconProps) {
  const d = outlines[name]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24"><path fill="none" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`
  const source = 'data:image/svg+xml;base64,' + fromByteArray(Uint8Array.from(svg, char => char.charCodeAt(0)))
  return <Image accessible={false} source={source} style={{ width: size, height: size }} />
}
