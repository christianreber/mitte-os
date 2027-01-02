import { StyleSheet } from 'react-native'
import type { CSSProperties } from 'react'

import type { PhotoProps } from './photo'

/** expo-image adds a style element with text on the web, which the content security policy blocks. */
export const Photo = ({ source, label = '', style, onSize, onError }: PhotoProps) => (
  <img
    src={source} alt={label} loading="lazy" decoding="async" style={{ objectFit: 'cover', ...(StyleSheet.flatten(style) as CSSProperties) }}
    onLoad={({ currentTarget }) => onSize?.(currentTarget.naturalWidth, currentTarget.naturalHeight)} onError={onError}
  />
)
