import { useState, type ReactNode } from 'react'
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { webUrl } from '@/data/config'
import { colors, spacing } from '@/theme/tokens'

import { Photo } from './photo'
import { T } from './text'
import { Wordmark } from './wordmark'

/** Keep the form mounted when the screen folds or the keyboard opens. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  const { width, height, fontScale } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const available = (width - insets.left - insets.right) / Math.max(1, fontScale)
  const split = available >= 640
  const portrait = '/medien/morgen-hochformat.webp'
  const panorama = '/medien/morgen.webp'
  const [failed, setFailed] = useState('')
  const banner = !split && height > 510 && failed !== panorama
  const size = Math.min(40, Math.max(34, available * 0.04))
  const padding = {
    paddingTop: banner ? 22 : Math.max(insets.top, spacing.xl),
    paddingBottom: Math.max(insets.bottom, 32),
    paddingLeft: split ? 0 : insets.left,
    paddingRight: insets.right
  }
  return (
    <View style={styles.layout}>
      {split && failed !== portrait && (
        <Photo source={webUrl(portrait)} style={{ width: available >= 1100 ? '47%' : '40%', height: '100%' }}
          onError={() => setFailed(portrait)} />
      )}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {banner && <Photo source={webUrl(panorama)} style={{ width: '100%', height: Math.min(228, height * 0.24) }}
          onError={() => setFailed(panorama)} />}
        <View style={[styles.panel, padding, split && styles.center]}>
          <View style={styles.form}>
            <Wordmark width={104} />
            <T variant="title" role="heading" style={{ fontSize: size, lineHeight: size * 1.1, letterSpacing: -size * 0.045 }}>{title}</T>
            {children}
          </View>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', backgroundColor: colors.background },
  scroll: { flex: 1, minWidth: 0 },
  content: { flexGrow: 1 },
  panel: { flexGrow: 1 },
  center: { justifyContent: 'center' },
  form: { alignSelf: 'center', width: '100%', maxWidth: 440, paddingHorizontal: spacing.xl, gap: spacing.lg }
})
