import { usePathname } from 'expo-router'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSelection } from '@/data/workspace'
import { geist, morning, useMorning } from '@/theme/morning'
import { colors, isWeb } from '@/theme/tokens'

import { HomeActions } from './home-actions'
import { MorningIcon, Wordmark } from './morning-icon'
import { NavigationMenu } from './navigation-menu'

const OpenMenu = createContext<(() => void) | null>(null)

export function MenuButton() {
  const { phone } = useMorning()
  const open = useContext(OpenMenu)
  if (!open) return null
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={phone ? 'Menü öffnen' : 'Seitenleiste einblenden'} style={styles.button}>
      <View style={styles.circle}><MorningIcon name={phone ? 'menu' : 'sidebar'} size={18} /></View>
    </Pressable>
  )
}

/** Inside the home route so pushing a detail never resizes the native stack. */
export function WorkspaceHeader() {
  const { phone, desktop } = useMorning()
  const { top } = useSafeAreaInsets()
  return (
    <View style={[styles.bar, { paddingTop: top, minHeight: top + (desktop ? 64 : 56), paddingHorizontal: phone ? 17 : 22 }]}>
      <MenuButton />
      {phone && <Wordmark width={78} />}
      <View style={styles.fill} />
      <HomeActions />
    </View>
  )
}

export function NavigationLayout({ children }: { children: ReactNode }) {
  const { left, right } = useSafeAreaInsets()
  const { phone } = useMorning()
  const path = usePathname()
  const offline = useSelection(state => state.offline)
  const [collapsed, setCollapsed] = useState(false)
  const [openedAt, setOpenedAt] = useState<string | null>(null)
  const [groups, setGroups] = useState({ projects: false, teams: false })
  // Dismiss on navigation or unfolding. Folding back must not reopen an old modal.
  if (openedAt !== null && (!phone || path !== openedAt)) setOpenedAt(null)
  const close = () => setOpenedAt(null)
  const open = () => phone ? setOpenedAt(path) : setCollapsed(false)
  const menu = (
    <NavigationMenu close={close} hide={() => setCollapsed(true)} groups={groups}
      toggle={group => setGroups(current => ({ ...current, [group]: !current[group] }))} />
  )

  return (
    <OpenMenu.Provider value={phone || collapsed ? open : null}>
      <View style={[styles.layout, { paddingLeft: left, paddingRight: right }]}>
        {!phone && !collapsed && menu}
        <View role="main" style={styles.fill}>
          {isWeb && path !== '/home' && <WorkspaceHeader />}
          {offline && <View role="status" style={styles.offline}>
            <Text style={styles.warning}>Der Dienst ist nicht erreichbar. Du siehst den letzten Stand.</Text>
          </View>}
          {children}
        </View>
      </View>
      {phone && openedAt !== null && (
        <Modal visible presentationStyle="fullScreen" supportedOrientations={['portrait', 'landscape']} onRequestClose={close}>
          {menu}
        </Modal>
      )}
    </OpenMenu.Provider>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  layout: { flex: 1, flexDirection: 'row', backgroundColor: morning.background },
  bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: morning.background, gap: 12, zIndex: 1 },
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 37, height: 37, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: morning.card, borderColor: morning.line, borderWidth: 0.8 },
  offline: { padding: 8, alignItems: 'center', backgroundColor: colors.warningSoft },
  warning: { ...geist(), color: morning.text, fontSize: 14 }
})
