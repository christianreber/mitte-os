import { useEffect, useRef, type ComponentRef, type ReactElement, type ReactNode } from 'react'
import { FlatList, ScrollView, StyleSheet, View } from 'react-native'
import type { ListRenderItem } from 'react-native'

import { colors, spacing } from '@/theme/tokens'

import { PageScroll } from './anchor'
import { Button } from './button'
import type { PageAction } from './page'
import { T } from './text'
import { WorkspaceHeader } from './workspace-header'

type HeaderProps = { title: string; large?: boolean; actions?: PageAction[] }

export function PageHeader({ title, actions = [] }: HeaderProps) {
  useEffect(() => { document.title = `${title} · MITTE OS` }, [title])
  return (
    <View style={styles.header}>
      <T variant="title" role="heading" aria-level={1} style={styles.title}>{title}</T>
      {actions.map(action => <Button key={action.label} label={action.label} icon={action.icon} onPress={action.onPress} />)}
    </View>
  )
}

export function Page({ children, footer, ...header }: HeaderProps & { children: ReactNode; footer?: ReactNode }) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  return (
    <View style={styles.page}>
      <WorkspaceHeader title={header.title} />
      <PageScroll.Provider value={scroll}>
        <ScrollView ref={scroll} contentContainerStyle={styles.content}>
          <PageHeader {...header} />
          {children}
        </ScrollView>
      </PageScroll.Provider>
      {footer && <View style={styles.footer}>{footer}</View>}
    </View>
  )
}

type ListPageProps<Item> = HeaderProps & {
  data: Item[]
  keyOf: (item: Item) => string
  renderItem: ListRenderItem<Item>
  top?: ReactElement
  empty: ReactElement
}
export function ListPage<Item>({ data, keyOf, renderItem, top, empty, ...header }: ListPageProps<Item>) {
  return (
    <View style={styles.page}>
      <WorkspaceHeader title={header.title} />
      <FlatList
        style={styles.page} data={data} keyExtractor={keyOf} renderItem={renderItem} ListEmptyComponent={empty}
        ListHeaderComponent={<><PageHeader {...header} />{top}</>} contentContainerStyle={styles.list}
      />
    </View>
  )
}

const column = { width: '100%', maxWidth: 844, marginHorizontal: 'auto' } as const
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.md },
  title: { flexGrow: 1, flexShrink: 1, minWidth: 132, letterSpacing: -0.75 },
  content: { ...column, paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  list: { ...column, paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  footer: { ...column, paddingHorizontal: spacing.lg, paddingBottom: spacing.md }
})
