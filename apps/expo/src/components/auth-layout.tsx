import { useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { webUrl } from '@/data/config'
import { useMorning } from '@/theme/morning'
import { colors } from '@/theme/tokens'

import { Photo } from './photo'

export function AuthLayout({ children }: { children: ReactNode }) {
  const { desktop, phone } = useMorning()
  const [unavailable, setUnavailable] = useState(false)
  return (
    <View style={styles.layout}>
      {!phone && !unavailable && (
        <View style={{ width: desktop ? '47%' : '40%' }}>
          <Photo source={webUrl('/medien/morgen-hochformat.webp')} style={styles.landscape} onError={() => setUnavailable(true)} />
        </View>
      )}
      <View style={styles.form}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', backgroundColor: colors.background },
  form: { flex: 1, minWidth: 0 },
  landscape: { width: '100%', height: '100%' }
})
