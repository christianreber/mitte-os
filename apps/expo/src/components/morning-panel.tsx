import { createContext, useContext, useRef, type ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { morning, useMorning } from '@/theme/morning'

import { MorningIcon } from './morning-icon'

export const panelLabels = { search: 'Suche', inbox: 'Posteingang', online: 'Gerade online', menu: 'Hauptnavigation' }
export type Panel = keyof typeof panelLabels
export const Panels = createContext<{ open: (name: Panel) => void; active?: Panel } | null>(null)
export function usePanels() {
  const panels = useContext(Panels)
  if (!panels) throw new Error('Workspace actions must be inside NavigationLayout')
  return panels
}

export function PanelClose({ onPress }: { onPress: () => void }) {
  const { phone, target } = useMorning()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Schließen" onPress={onPress}
      style={({ pressed }) => [styles.close, { width: target, height: target }, pressed && styles.pressed]}>
      <View style={phone && styles.circle}>
        <MorningIcon name="close" size={16} color={phone ? morning.text : morning.muted} />
      </View>
    </Pressable>
  )
}

// Keep the subtree mounted when a fold or resize changes the placement.
export function MorningPanel({ name, close, children }: {
  name: Exclude<Panel, 'menu'>; close: () => void; children: ReactNode
}) {
  const { phone, duo, header } = useMorning()
  const { top, bottom, left, right } = useSafeAreaInsets()
  const search = name === 'search'
  const inbox = name === 'inbox'
  const start = useRef(0)
  const gap = phone ? (inbox || search ? 0 : 10) : 14
  const placement = phone ? (search ? styles.full : inbox ? styles.sheet : styles.round)
    : search ? { width: duo ? 566 : 636, height: duo ? 436 : 460 }
      : { width: inbox ? (duo ? 436 : 424) : (duo ? 354 : 316) }
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' && search ? 'padding' : undefined}
      style={[styles.layer, search ? styles.center : phone ? styles.lower : styles.floating, phone && search && styles.opaque,
        { paddingTop: top + (search ? gap : header), paddingLeft: left + gap, paddingRight: right + gap,
          paddingBottom: phone && inbox ? 0 : bottom + gap }]}>
      <Pressable accessible={false} aria-hidden tabIndex={-1} style={StyleSheet.absoluteFill} onPress={close} />
      <View nativeID="morning-panel" testID="morning-panel" accessibilityViewIsModal onAccessibilityEscape={close}
        style={[styles.panel, placement, phone && inbox && { paddingBottom: bottom }]}>
        {phone && inbox && (
          <View onStartShouldSetResponder={() => true}
            onResponderGrant={event => { start.current = event.nativeEvent.pageY }}
            onResponderRelease={event => { if (event.nativeEvent.pageY - start.current > 48) close() }}>
            <View style={styles.grip} />
          </View>
        )}
        {children}
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  layer: { flex: 1, backgroundColor: morning.scrim },
  opaque: { backgroundColor: morning.card },
  center: { alignItems: 'center', justifyContent: 'center' },
  lower: { justifyContent: 'flex-end' },
  floating: { alignItems: 'flex-end', backgroundColor: 'transparent' },
  panel: { backgroundColor: morning.card, borderRadius: 16, maxWidth: '100%', maxHeight: '100%', flexShrink: 1,
    boxShadow: '0px 5px 24px #32221026', borderWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  full: { width: '100%', flex: 1, borderRadius: 0, borderWidth: 0 },
  round: { borderRadius: 22 },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  grip: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 9, backgroundColor: morning.badge },
  close: { justifyContent: 'center', alignItems: 'center', borderRadius: 22 },
  pressed: { backgroundColor: morning.sidebar },
  circle: { width: 33, height: 33, alignItems: 'center', justifyContent: 'center', borderRadius: 17,
    backgroundColor: morning.card, borderWidth: StyleSheet.hairlineWidth, borderColor: morning.line }
})
