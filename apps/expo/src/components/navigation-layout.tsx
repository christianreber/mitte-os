import { usePathname } from 'expo-router'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSelection } from '@/data/workspace'
import { AppDownloads } from '@/screens/on-demand'
import { geist, morning, useMorning } from '@/theme/morning'
import { colors, isWeb } from '@/theme/tokens'

import type { Filter } from './discussion-filters'
import { AccountMenu } from './account-menu'
import { DiscussionRail } from './discussion-rail'
import { OnlineList } from './home-actions'
import { OpenMenu } from './workspace-header'
import { MorningPanel, Panels, panelLabels, useOnlineHover, type Panel } from './morning-panel'
import { NoticeHost } from './notice'
import { WorkspaceInbox } from './workspace-inbox'
import { WorkspaceSearch } from './workspace-search'
import { NavigationMenu } from './navigation-menu'

// The desktop apps need no download, and native phones have their own store.
const downloadable = isWeb && !navigator.userAgent.includes('Electron/')

const railKey = 'mitte-sidebar-collapsed'
function rememberedRail() {
  try { return isWeb && !!localStorage.getItem(railKey) } catch { return false }
}

export function NavigationLayout({ children }: { children: ReactNode }) {
  const { left, right, top, bottom } = useSafeAreaInsets()
  const { phone, duo, desktop, compact, split } = useMorning()
  const path = usePathname()
  const [picked, pick] = useState<Filter>()
  const messages = /^\/messages(?:\/|$)/.test(path)
  const [, question, topic] = /^\/question\/([^/]+)(?:\/([^/]+))?$/.exec(path) || []
  const detail = question && question !== 'new' && topic !== 'edit'
  if (picked && !detail) pick(undefined)
  const showQuestions = !desktop && split && detail
  const contextual = messages || !!showQuestions
  const drawer = (phone && !split) || (!compact && !desktop && contextual)
  const offline = useSelection(state => state.offline)
  const [collapsed, collapse] = useState(rememberedRail)
  function setCollapsed(next: boolean) {
    collapse(next)
    try { localStorage.setItem(railKey, next ? '1' : '') } catch { /* Storage disabled. */ }
  }
  const rail = compact && !phone && (duo || collapsed)
  const hidden = !compact && collapsed
  // Expanding the rail on a narrow desktop must leave room for secondary panes.
  const overlay = compact && duo
  const [surface, setSurface] = useState<{ name: Panel; path: string; overlay: boolean } | null>(null)
  const [groups, setGroups] = useState({ projects: false, teams: false })
  const trigger = useRef<HTMLElement | null>(null)
  const active = surface?.name
  const hover = useOnlineHover(isWeb && (compact || !phone) && !active, path)
  // Only the navigation drawer disappears on unfold. Keep search text and scroll positions.
  if (surface && (path !== surface.path || (active === 'menu' && !(surface.overlay ? overlay : drawer)))) setSurface(null)
  const close = () => setSurface(null)
  function dismiss() {
    close()
    const previous = trigger.current
    // The modal may already have restored focus, or a new interaction may
    // have moved it elsewhere. Only recover focus if the page lost it.
    if (previous) requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return
      const next = previous.isConnected ? previous : document.querySelector<HTMLElement>('#workspace-menu, [role="navigation"] a[href$="/search"]')
      next?.focus({ preventScroll: true })
    })
  }
  const open = useCallback((name: Panel) => {
    if (isWeb && !active) trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setSurface({ name, path, overlay })
  }, [active, path, overlay])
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
  const showMenu = () => drawer || overlay ? open('menu') : setCollapsed(false)
  const menu = (modal = false) => (
    <NavigationMenu drawer={drawer} rail={rail && !modal} close={close}
      resize={modal ? dismiss : rail ? showMenu : () => setCollapsed(true)} groups={groups}
      toggle={group => setGroups(current => ({ ...current, [group]: !current[group] }))} />
  )

  return (
    <Panels.Provider value={{ open, active, hover }}>
      <OpenMenu.Provider value={drawer || hidden ? showMenu : null}>
        <View style={[styles.layout, { paddingLeft: left, paddingRight: right }]}
          {...(isWeb && active === 'menu' && { inert: true, 'aria-hidden': true })}>
          {isWeb && <a className="skip-content" href="#workspace-content" onClick={event => {
            event.preventDefault()
            const main = document.getElementById('workspace-content')!
            const target = main.querySelector<HTMLElement>('[role="log"]')
              ?? main.querySelector<HTMLElement>('h1, [role="heading"][aria-level="1"]') ?? main
            if (target.tabIndex < 0) target.tabIndex = -1
            target.focus()
          }}>Zum Inhalt springen</a>}
          {!drawer && !hidden && menu()}
          {showQuestions && <View style={{ paddingTop: top, paddingBottom: bottom, backgroundColor: morning.sidebar }}>
            <DiscussionRail id={question} topic={topic} picked={picked} pick={pick} />
          </View>}
          <View role="main" nativeID="workspace-content" style={styles.fill}>
            {offline && <View role="status" style={styles.offline}>
              <Text style={styles.warning}>Der Dienst ist nicht erreichbar. Du siehst den letzten Stand.</Text>
            </View>}
            {children}
          </View>
        </View>
        {hover.visible && (
          <MorningPanel name="online" hover={hover} close={hover.close}>
            <OnlineList close={hover.close} />
          </MorningPanel>
        )}
        {active && (
          <Modal visible transparent supportedOrientations={['portrait', 'landscape']}
            {...(isWeb && { 'aria-label': panelLabels[active] })} onRequestClose={dismiss}>
            {active === 'menu' && (phone && !compact && !split ? menu(true) : (
              <View style={styles.drawer}>
                <Pressable accessible={false} aria-hidden tabIndex={-1} style={StyleSheet.absoluteFill} onPress={dismiss} />
                {menu(true)}
              </View>
            ))}
            {active !== 'menu' && (
              <MorningPanel name={active} close={dismiss} rail={rail}>
                {active === 'search' && <WorkspaceSearch close={close} dismiss={dismiss} />}
                {active === 'inbox' && <WorkspaceInbox close={close} dismiss={dismiss} />}
                {active === 'online' && <OnlineList close={close} />}
                {active === 'account' && <AccountMenu close={close} download={downloadable ? () => open('download') : undefined} />}
                {active === 'download' && <AppDownloads close={close} dismiss={dismiss} />}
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
