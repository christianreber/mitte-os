import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View, type PointerEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { morning, useMorning } from '@/theme/morning'
import { desktopLayout } from '@/theme/tokens'

import { MorningIcon } from './morning-icon'

export const panelLabels = { search: 'Suche', inbox: 'Posteingang', online: 'Gerade online', account: 'Einstellungen', download: 'Mitte App laden', menu: 'Hauptnavigation' }
export type Panel = keyof typeof panelLabels
type OnlineHover = ReturnType<typeof useOnlineHover>
export const Panels = createContext<{ open: (name: Panel) => void; active?: Panel; hover: OnlineHover } | null>(null)
export function usePanels() {
  const panels = useContext(Panels)
  if (!panels) throw new Error('Workspace actions must be inside NavigationLayout')
  return panels
}

// Keep mouse previews outside the modal focus trap. A press still opens the regular dialog.
export function useOnlineHover(enabled: boolean, path: string) {
  const [previewPath, setPreviewPath] = useState<string>()
  const visible = enabled && path === previewPath
  if (previewPath !== undefined && !visible) setPreviewPath(undefined)
  const delay = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const cancel = useCallback(() => {
    clearTimeout(delay.current)
    delay.current = undefined
  }, [])
  const close = useCallback(() => {
    cancel()
    setPreviewPath(undefined)
  }, [cancel])
  useEffect(() => cancel, [enabled, path, cancel])
  useEffect(() => {
    if (!visible) return
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) close()
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('blur', close)
    }
  }, [visible, close])

  // Require real movement so dismissing a dialog under a stationary mouse won't reopen it.
  function move({ nativeEvent }: PointerEvent) {
    if (!enabled || nativeEvent.pointerType !== 'mouse' || nativeEvent.buttons) return
    if (visible) cancel()
    else delay.current ??= setTimeout(() => setPreviewPath(path), 100)
  }
  function leave({ nativeEvent }: PointerEvent) {
    if (nativeEvent.pointerType !== 'mouse') return
    cancel()
    if (visible) delay.current = setTimeout(close, 250)
  }
  return { visible, move, leave, cancel, close }
}

export function PanelClose({ onPress }: { onPress: () => void }) {
  const { phone, compact, target } = useMorning()
  const round = phone && !compact
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Schließen" onPress={onPress}
      style={({ pressed }) => [styles.close, { width: target, height: target }, pressed && styles.pressed]}>
      <View style={round && styles.circle}>
        <MorningIcon name="close" size={16} color={round ? morning.text : morning.muted} />
      </View>
    </Pressable>
  )
}

// Keep the subtree mounted when a fold or resize changes the placement.
export function MorningPanel({ name, close, children, hover, rail }: {
  name: Exclude<Panel, 'menu'>; close: () => void; children: ReactNode; hover?: OnlineHover; rail?: boolean
}) {
  const { phone, duo, compact, header } = useMorning()
  const { top, bottom, left, right } = useSafeAreaInsets()
  const search = name === 'search'
  const inbox = name === 'inbox'
  const account = name === 'account'
  // These panels have no close button of their own.
  const closable = name === 'online' || account
  const start = useRef(0)
  const bottomSheet = phone && !hover
  const download = name === 'download'
  const gap = account && !bottomSheet ? 8 : bottomSheet ? (inbox || search ? 0 : 10) : 14
  const placement = bottomSheet ? (search ? styles.full : inbox ? styles.sheet : styles.round)
    : search ? { width: duo ? 566 : 636, height: duo ? 436 : 460 }
      : { width: account ? 232 : download ? 400 : inbox ? (duo ? 436 : 424) : (compact ? 284 : 318) }
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' && search ? 'padding' : undefined}
      role={hover ? 'dialog' : undefined} accessibilityLabel={hover ? panelLabels[name] : undefined}
      style={[styles.layer, hover && styles.preview, search || (download && !bottomSheet) ? styles.center : bottomSheet ? styles.lower : styles.floating, phone && search && styles.opaque, account && !bottomSheet && styles.account,
        { paddingTop: top + (search || download ? gap : header), paddingLeft: left + gap + (account && rail ? desktopLayout.rail : 0), paddingRight: right + gap,
          paddingBottom: phone && inbox ? 0 : bottom + gap + (account && !rail && !bottomSheet ? header : 0) }]}>
      {!hover && <Pressable accessible={closable} aria-hidden={!closable}
        accessibilityRole="button" accessibilityLabel="Schließen" tabIndex={-1} style={StyleSheet.absoluteFill} onPress={close} />}
      <View nativeID="morning-panel" testID="morning-panel" accessibilityViewIsModal={!hover} onAccessibilityEscape={close}
        onPointerEnter={hover?.cancel} onPointerLeave={hover?.leave}
        style={[styles.panel, placement, phone && inbox && { paddingBottom: bottom }]}>
        {bottomSheet && !compact && !search && (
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
  preview: { ...StyleSheet.absoluteFill, pointerEvents: 'box-none', zIndex: 2 },
  opaque: { backgroundColor: morning.card },
  center: { alignItems: 'center', justifyContent: 'center' },
  lower: { justifyContent: 'flex-end' },
  floating: { alignItems: 'flex-end', backgroundColor: 'transparent' },
  account: { alignItems: 'flex-start', justifyContent: 'flex-end' },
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
