import { Link, usePathname, type Href } from 'expo-router'
import { Fragment, useContext } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { useSelection } from '@/data/workspace'
import { isClosed } from '@/domain/discussions'
import { geist, morning, useMorning } from '@/theme/morning'

import { PageScroll } from './anchor'
import { MorningIcon } from './morning-icon'

// Reuse the screen's visible title. The path never needs to look up private
// records (e.g. moderated article revisions) or remember browser history.
export function useParent(): [string, Href] | undefined {
  const [, area, id, part] = usePathname().split('/')
  const question = useSelection(state => area === 'question' && id !== 'new'
    ? state.data.fragen.find(item => item.id === id) : undefined)
  switch (area) {
    case 'question':
      if (question?.vorstellung || part === 'introductions') return ['Vorstellungen', '/questions/introductions']
      if (question?.umfrage?.zentral) return ['Abstimmungen', '/polls']
      return ['Diskussionen', ((question && isClosed(question) ? '/closed' : '/questions')
        + (part && part !== 'edit' ? '/' + part : '')) as Href]
    case 'resolution': return ['Diskussionen', '/questions']
    case 'decision': return ['Entscheidungen', '/decisions']
    case 'task': return ['Aufgaben', '/tasks']
    case 'tasks': return id === 'roadmap' || id === 'created' ? ['Aufgaben', '/tasks'] : undefined
    case 'project': return ['Projekte', '/projects']
    case 'team': return id ? ['Teams', '/team'] : undefined
    case 'events': return id && id !== 'archive' ? ['Termine', '/events'] : undefined
    case 'library': return id ? ['Dokumentation', '/library'] : undefined
    case 'members': return id ? ['Mitglieder', '/members'] : undefined
    case 'applications': return id ? ['Bewerbungen', '/applications'] : ['Mitglieder', '/members']
    case 'support': return id && id !== 'closed' ? ['Feedback', '/support'] : undefined
  }
}

export function Breadcrumb({ title, native = false }: { title?: string; native?: boolean }) {
  const parent = useParent()
  const scroll = useContext(PageScroll)
  const { phone, compact, type, target } = useMorning()
  const labelSize = compact ? type.nav : phone && !parent ? 14 : 13
  if (native && !parent) return <Text numberOfLines={1} style={styles.nativeTitle}>{title}</Text>
  // Only the home screen omits its title. A detail title can itself be “Start”.
  const ancestors: [string, Href][] = []
  const home = !native && title === undefined
  if (!native) ancestors.push(['Start', '/home'])
  if (parent) ancestors.push(parent)
  const sameTitle = parent && title === parent[0]
  return (
    <View role="navigation" aria-label="Seitenpfad" nativeID={!native && parent ? 'detail-path' : undefined}
      style={[styles.trail, phone && styles.narrow]}>
      {ancestors.map(([label, href], i) => (
        <Fragment key={label}>
          <Link href={href} asChild replace={native || home}>
            <Pressable accessibilityRole="link" accessibilityLabel={label} aria-current={home ? 'page' : undefined}
              onPress={home ? () => scroll?.current?.scrollTo({ y: 0, animated: false }) : undefined}
              style={{ ...styles.link, minHeight: target, paddingRight: target - 28, marginRight: 28 - target }}>
              {native && sameTitle && <MorningIcon name="previous" size={16} color={morning.muted} />}
              <Text numberOfLines={1} style={[home ? styles.current : styles.label, { fontSize: labelSize }]}>{label}</Text>
            </Pressable>
          </Link>
          {i < ancestors.length - 1 && <MorningIcon name="next" size={phone ? 10 : 13} color={morning.muted} />}
        </Fragment>
      ))}
      {!home && !sameTitle && <View style={[styles.trail, phone && styles.narrow, !native && styles.rest]}>
        {!!ancestors.length && <MorningIcon name="next" size={phone ? 10 : 13} color={morning.muted} />}
        <Text numberOfLines={1} aria-current="page" style={[styles.current, { fontSize: labelSize }, native && styles.nativeCurrent]}>
          {title}
        </Text>
      </View>}
    </View>
  )
}

const styles = StyleSheet.create({
  trail: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, minWidth: 0, gap: 5 },
  narrow: { gap: 1 },
  // Even “Start” (30 wide) fills the target. The padding reaches below the arrow without pushing it away.
  link: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 2 },
  label: { ...geist(), color: morning.muted, flexShrink: 1 },
  current: { ...geist('list'), color: morning.text, flexShrink: 1 },
  nativeCurrent: { maxWidth: 310 },
  // Preserve the links before allocating spare width to a potentially long title.
  rest: { flex: 1 },
  nativeTitle: { ...geist(615), color: morning.text, fontSize: 17 }
})
