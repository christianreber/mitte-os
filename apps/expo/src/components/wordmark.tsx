import { Image } from 'react-native'

export function Wordmark({ width }: { width: number }) {
  return <Image source={require('../../assets/wordmark.png')} accessible accessibilityLabel="MITTE" resizeMode="contain"
    style={{ width, height: width * 99 / 429 }} />
}
