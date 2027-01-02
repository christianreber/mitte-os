import { Image, StyleSheet } from 'react-native'

import type { PhotoProps } from './photo'

/** expo-image loads without the session cookie on Android, so protected images would answer with 401. */
export const Photo = ({ source, label, style, onSize, onError }: PhotoProps) => (
  <Image
    source={{ uri: source }} accessibilityLabel={label} accessible={!!label} resizeMode="cover" fadeDuration={150}
    style={StyleSheet.flatten(style)}
    onLoad={({ nativeEvent: { source: { width, height } } }) => onSize?.(width, height)} onError={onError}
  />
)
