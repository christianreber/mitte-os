import { Image } from 'expo-image'
import { StyleSheet } from 'react-native'
import type { ImageStyle, StyleProp } from 'react-native'

export type PhotoProps = {
  source: string
  /** Empty for decoration next to a visible name. */
  label?: string
  style?: StyleProp<ImageStyle>
  onSize?: (width: number, height: number) => void
  onError?: () => void
}

export const Photo = ({ source, label, style, onSize, onError }: PhotoProps) => (
  <Image
    source={source} accessibilityLabel={label} accessible={!!label} contentFit="cover" transition={150} style={StyleSheet.flatten(style)}
    onLoad={({ source: { width, height } }) => onSize?.(width, height)} onError={onError}
  />
)
