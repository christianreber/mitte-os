import { Link, usePathname, type Href } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { useSelection } from '@/data/workspace'
import { isClosed } from '@/domain/discussions'
import { geist, morning, useMorning } from '@/theme/morning'

import { MorningIcon } from './morning-icon'

// Reuse the screen's visible title. The path never needs to look up private
// records (e.g. moderated article revisions) or remember browser history.
function useParent(): [string, Href] | undefined {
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
    case 'account': return id ? ['Mein Konto', '/account'] : undefined
    case 'about':
    case 'updates': return ['Mein Konto', '/account']
  }
}

export function Breadcrumb({ title, native = false }: { title: string; native?: boolean }) {
  const parent = useParent()
  const { phone, compact, type, target } = useMorning()
  const labelSize = compact ? type.nav : phone ? 14 : 13
  if (native && !parent) return <Text numberOfLines={1} style={styles.nativeTitle}>{title}</Text>
  // Keep the section name even in the drawer layout. Only details shorten to a back link.
  const [label, href] = parent ?? ['Start', '/home'] as const
  const backOnly = !!parent && (phone || title === label)
  return (
    <View role="navigation" aria-label="Seitenpfad" style={styles.trail}>
      <Link href={href} asChild replace>
        <Pressable accessibilityRole="link" accessibilityLabel={label} style={{ ...styles.link, minHeight: target, minWidth: target }}>
          {backOnly && <MorningIcon name="previous" size={16} color={morning.muted} />}
          <Text numberOfLines={1} style={[styles.label, { fontSize: labelSize }, backOnly && styles.back]}>{label}</Text>
        </Pressable>
      </Link>
      {!backOnly && <>
        <MorningIcon name="next" size={13} color={morning.muted} />
        <Text numberOfLines={1} aria-current="page" style={[styles.current, { fontSize: labelSize }]}>{title}</Text>
      </>}
    </View>
  )
}

const styles = StyleSheet.create({
  trail: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, minWidth: 0, gap: 5 },
  link: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 2 },
  label: { ...geist(), color: morning.muted, flexShrink: 1 },
  back: { color: morning.text },
  current: { ...geist('list'), color: morning.text, flexShrink: 1, maxWidth: 310 },
  nativeTitle: { ...geist(615), color: morning.text, fontSize: 17 }
})
