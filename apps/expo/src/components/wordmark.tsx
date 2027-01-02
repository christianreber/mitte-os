import { Image, Linking, Pressable } from 'react-native'

import { webUrl } from '@/data/config'
import { useDensity, isWeb } from '@/theme/tokens'

export function Wordmark({ width }: { width: number }) {
  const { touchTarget } = useDensity()
  // The public site redirects signed-in visitors back into /os without this fragment.
  const site = '/#anfang'
  const link = isWeb ? { href: site } : { onPress: () => Linking.openURL(webUrl(site)) }
  return (
    <Pressable accessibilityRole="link" accessibilityLabel="MITTE-Website" {...link}
      style={({ pressed }) => ({ justifyContent: 'center', minHeight: touchTarget, opacity: pressed ? 0.65 : 1 })}>
      <Image source={require('../../assets/wordmark.png')} accessible={false} resizeMode="contain"
        style={{ width, height: width * 99 / 429 }} />
    </Pressable>
  )
}
