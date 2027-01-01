import { usePathname } from 'expo-router'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSelection } from '@/data/workspace'
import { geist, morning, useMorning } from '@/theme/morning'
import { colors, isWeb } from '@/theme/tokens'

import { DiscussionRail } from './discussion-rail'
import { OnlineList } from './home-actions'
import { OpenMenu } from './workspace-header'
import { MorningPanel, Panels, panelLabels, useOnlineHover, type Panel } from './morning-panel'
import { NoticeHost } from './notice'
import { WorkspaceInbox } from './workspace-inbox'
import { WorkspaceSearch } from './workspace-search'
import { NavigationMenu } from './navigation-menu'

export function NavigationLayout({ children }: { children: ReactNode }) {
  const { left, right, top, bottom } = useSafeAreaInsets()
  const { phone, duo } = useMorning()
  const path = usePathname()
  const messages = /^\/messages(?:\/|$)/.test(path)
  const [, question, topic] = (duo && /^\/question\/([^/]+)(?:\/([^/]+))?$/.exec(path)) || []
  const showQuestions = question && question !== 'new' && topic !== 'edit'
  const contextual = messages || showQuestions
    || /^\/library\/(?!new$)[^/]+/.test(path)
    || /^\/(?:(?:account|applications|support)(?:\/|$)|about$|updates$|members\/invite$)/.test(path)
  const drawer = phone || (duo && contextual)
  const offline = useSelection(state => state.offline)
  const [collapsed, setCollapsed] = useState(false)
  const [surface, setSurface] = useState<{ name: Panel; path: string } | null>(null)
  const [groups, setGroups] = useState({ projects: false, teams: false })
  const trigger = useRef<HTMLElement | null>(null)
  const active = surface?.name
  const hover = useOnlineHover(isWeb && !phone && !active, path)
  // Only the navigation drawer disappears on unfold. Keep search text and scroll positions.
  if (surface && (path !== surface.path || (active === 'menu' && !drawer))) setSurface(null)
  const close = () => setSurface(null)
  function dismiss() {
    close()
    const previous = trigger.current
    // The modal may already have restored focus, or a new interaction may
    // have moved it elsewhere. Only recover focus if the page lost it.
    if (previous) requestAnimationFrame(() => {
      if (previous.isConnected && document.activeElement === document.body) previous.focus({ preventScroll: true })
    })
  }
  const open = useCallback((name: Panel) => {
    if (isWeb && !active) trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setSurface({ name, path })
  }, [active, path])
  useEffect(() => {
    if (!isWeb) return
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.shiftKey || event.altKey || !(event.metaKey || event.ctrlKey)) return
      if (event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      if (active !== 'search' && (active || path !== '/search')) open('search')
      else document.querySelector<HTMLInputElement>('#workspace-search-field input')?.focus()
    }
    window.addEventListener('keydown', keyboard, true)
    return () => window.removeEventListener('keydown', keyboard, true)
  }, [active, open, path])
  const showMenu = () => drawer ? open('menu') : setCollapsed(false)
  const menu = (
    <NavigationMenu drawer={drawer} close={close} hide={() => setCollapsed(true)} groups={groups}
      toggle={group => setGroups(current => ({ ...current, [group]: !current[group] }))} />
  )

  return (
    <Panels.Provider value={{ open, active, hover }}>
      <OpenMenu.Provider value={drawer || collapsed ? showMenu : null}>
        <View style={[styles.layout, { paddingLeft: left, paddingRight: right }]}>
          {!drawer && !collapsed && menu}
          {showQuestions && <View style={{ paddingTop: top, paddingBottom: bottom, backgroundColor: morning.sidebar }}>
            <DiscussionRail id={question} topic={topic} />
          </View>}
          <View role="main" style={styles.fill}>
            {offline && <View role="status" style={styles.offline}>
              <Text style={styles.warning}>Der Dienst ist nicht erreichbar. Du siehst den letzten Stand.</Text>
            </View>}
            {children}
          </View>
        </View>
        {hover.visible && (
          <MorningPanel name="online" hover={hover} close={hover.close}>
            <OnlineList close={hover.close} dismiss={hover.close} />
          </MorningPanel>
        )}
        {active && (
          <Modal visible transparent supportedOrientations={['portrait', 'landscape']}
            {...(isWeb && { 'aria-label': panelLabels[active] })} onRequestClose={dismiss}>
            {active === 'menu' && (phone ? menu : (
              <View style={styles.drawer}>
                <Pressable accessible={false} aria-hidden tabIndex={-1} style={StyleSheet.absoluteFill} onPress={dismiss} />
                {menu}
              </View>
            ))}
            {active !== 'menu' && (
              <MorningPanel name={active} close={dismiss}>
                {active === 'search' && <WorkspaceSearch close={close} dismiss={dismiss} />}
                {active === 'inbox' && <WorkspaceInbox close={close} dismiss={dismiss} />}
                {active === 'online' && <OnlineList close={close} dismiss={dismiss} />}
              </MorningPanel>
            )}
            <NoticeHost />
          </Modal>
        )}
      </OpenMenu.Provider>
    </Panels.Provider>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  drawer: { flex: 1, flexDirection: 'row', backgroundColor: morning.scrim },
  layout: { flex: 1, flexDirection: 'row', backgroundColor: morning.background },
  offline: { padding: 8, alignItems: 'center', backgroundColor: colors.warningSoft },
  warning: { ...geist(), color: morning.text, fontSize: 14 }
})
